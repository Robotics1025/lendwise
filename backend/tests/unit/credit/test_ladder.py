"""ADR 0007: every ladder transition, manual overrides and policy changes."""

from datetime import timedelta

import pytest

from lending.credit.domain.events import BorrowingLimitChanged
from lending.credit.domain.ladder import (
    BorrowerLimit,
    InvalidLimit,
    LimitCause,
    LoanClosed,
    LoanOutcome,
)
from tests.credit_support import ladder, ugx
from tests.support import SUBMITTED_AT

T0 = SUBMITTED_AT
POLICY = ladder()
CEILING = ugx(5_000_000)


def closed(outcome: LoanOutcome, loan: str = "loan-1", days: int = 1) -> LoanClosed:
    return LoanClosed(
        loan_id=loan, borrower_id="b-1", outcome=outcome, occurred_at=T0 + timedelta(days=days)
    )


def fresh() -> BorrowerLimit:
    return BorrowerLimit.start("b-1", POLICY, T0)


def test_a_new_record_starts_at_the_start_level() -> None:
    record = fresh()
    assert (record.level, record.frozen, record.limit(POLICY)) == (1, False, ugx(100_000))
    [start] = record.history
    assert start.cause is LimitCause.POLICY_START


def test_on_time_repayment_promotes_one_level() -> None:
    record = fresh()
    change = record.close_loan(closed(LoanOutcome.REPAID_ON_TIME), POLICY)
    assert record.level == 2 and record.limit(POLICY) == ugx(200_000)
    assert (change.cause, change.from_limit, change.to_limit) == (
        LimitCause.PROMOTION,
        ugx(100_000),
        ugx(200_000),
    )


def test_on_time_at_the_top_level_holds() -> None:
    record = fresh()
    for n in range(7):
        record.close_loan(closed(LoanOutcome.REPAID_ON_TIME, f"loan-{n}", n + 1), POLICY)
    assert record.level == 6 and record.limit(POLICY) == ugx(2_000_000)
    assert record.history[-1].cause is LimitCause.HOLD


def test_late_repayment_holds() -> None:
    record = fresh()
    record.close_loan(closed(LoanOutcome.REPAID_ON_TIME), POLICY)
    change = record.close_loan(closed(LoanOutcome.REPAID_LATE, "loan-2", 2), POLICY)
    assert record.level == 2 and not record.frozen
    assert change.cause is LimitCause.HOLD and change.from_limit == change.to_limit


def test_default_demotes_to_start_and_freezes() -> None:
    record = fresh()
    for n in range(3):
        record.close_loan(closed(LoanOutcome.REPAID_ON_TIME, f"loan-{n}", n + 1), POLICY)
    change = record.close_loan(closed(LoanOutcome.DEFAULTED, "loan-9", 9), POLICY)
    assert record.level == 1 and record.frozen
    assert (change.cause, change.from_limit, change.to_limit) == (
        LimitCause.DEMOTION,
        ugx(700_000),
        ugx(100_000),
    )


def test_frozen_borrower_is_not_promoted_and_unfreezes_when_the_default_is_repaid() -> None:
    record = fresh()
    record.close_loan(closed(LoanOutcome.DEFAULTED), POLICY)
    held = record.close_loan(closed(LoanOutcome.REPAID_ON_TIME, "loan-2", 2), POLICY)
    assert held.cause is LimitCause.HOLD and record.level == 1 and record.frozen

    change = record.close_loan(closed(LoanOutcome.REPAID_AFTER_DEFAULT, "loan-1", 3), POLICY)
    assert not record.frozen and record.level == 1
    assert change.cause is LimitCause.HOLD and "unfrozen" in (change.reason or "")

    record.close_loan(closed(LoanOutcome.REPAID_ON_TIME, "loan-3", 4), POLICY)
    assert record.level == 2


def test_manual_override_is_audited_and_ends_at_the_next_ladder_event() -> None:
    record = fresh()
    change = record.adjust(
        ugx(900_000),
        ceiling=CEILING,
        actor_id="cm-1",
        reason="Long salary history",
        at=T0,
        policy=POLICY,
    )
    assert record.limit(POLICY) == ugx(900_000) and record.level == 1
    assert (change.cause, change.actor_id, change.reason) == (
        LimitCause.MANUAL,
        "cm-1",
        "Long salary history",
    )
    events = [e for e in record.pull_events() if isinstance(e, BorrowingLimitChanged)]
    assert events[-1].actor_id == "cm-1" and events[-1].cause == "manual"

    record.close_loan(closed(LoanOutcome.REPAID_ON_TIME), POLICY)
    assert record.manual_limit is None and record.limit(POLICY) == ugx(200_000)


@pytest.mark.parametrize(
    ("limit", "reason"),
    [
        (ugx(5_000_001), "Long enough"),
        (ugx(-1), "Long enough"),
        (ugx(1), "shor"),
        (ugx(1), "x" * 501),
    ],
)
def test_manual_override_bounds(limit: object, reason: str) -> None:
    with pytest.raises(InvalidLimit):
        fresh().adjust(
            limit,  # type: ignore[arg-type]
            ceiling=CEILING,
            actor_id="cm-1",
            reason=reason,
            at=T0,
            policy=POLICY,
        )


def test_manual_limit_of_zero_is_allowed() -> None:
    record = fresh()
    record.adjust(
        ugx(0), ceiling=CEILING, actor_id="cm-1", reason="Fraud check", at=T0, policy=POLICY
    )
    assert record.limit(POLICY) == ugx(0)


def test_policy_change_keeps_the_level_index() -> None:
    record = fresh()
    for n in range(2):
        record.close_loan(closed(LoanOutcome.REPAID_ON_TIME, f"loan-{n}", n + 1), POLICY)
    new = ladder(amounts=("50000", "150000", "300000", "600000"))

    change = record.remap(POLICY, new, version=2, actor_id="ap-1", at=T0 + timedelta(days=5))

    assert change is not None and record.level == 3
    assert (change.cause, change.from_limit, change.to_limit) == (
        LimitCause.POLICY_CHANGE,
        ugx(400_000),
        ugx(300_000),
    )


def test_policy_change_with_fewer_levels_clamps_to_the_new_top() -> None:
    record = fresh()
    for n in range(5):
        record.close_loan(closed(LoanOutcome.REPAID_ON_TIME, f"loan-{n}", n + 1), POLICY)
    record.remap(POLICY, ladder(amounts=("1", "2")), version=2, actor_id="ap", at=T0)
    assert record.level == 2


def test_policy_change_leaves_a_manual_override_alone() -> None:
    record = fresh()
    record.adjust(
        ugx(800_000), ceiling=CEILING, actor_id="cm", reason="Reviewed", at=T0, policy=POLICY
    )
    assert record.remap(POLICY, ladder(amounts=("1", "2")), version=2, actor_id="ap", at=T0) is None
    assert record.limit(POLICY) == ugx(800_000)


def test_a_loan_of_another_borrower_is_refused() -> None:
    fact = LoanClosed(
        loan_id="l", borrower_id="other", outcome=LoanOutcome.REPAID_ON_TIME, occurred_at=T0
    )
    with pytest.raises(InvalidLimit):
        fresh().close_loan(fact, POLICY)
