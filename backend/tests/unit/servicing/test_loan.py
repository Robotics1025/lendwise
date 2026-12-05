"""Loan aggregate rules (ADR 0004, ADR 0010). Amounts are test fixtures."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest

from lending.servicing.application.service import loan_terms
from lending.servicing.domain.loan import (
    AttemptStatus,
    InvalidLoan,
    JournalEntry,
    JournalLine,
    Loan,
    LoanActivated,
    LoanRepaid,
    LoanStatus,
    Outcome,
    RepaymentBelowMinimum,
)
from lending.shared.domain.model import StateConflict
from lending.shared.domain.money import Money
from tests.servicing_support import ACCEPTED_AT, BORROWER, PHONE, offer

AT = ACCEPTED_AT


def ugx(amount: int) -> Money:
    return Money.of(amount, "UGX")


def new_loan(*, enabled: bool = True) -> Loan:
    return Loan.open(
        id=uuid4(),
        borrower_id=BORROWER,
        terms=loan_terms(offer()),
        payout_id=uuid4(),
        msisdn=PHONE,
        payouts_enabled=enabled,
        at=AT,
    )


def active_loan() -> Loan:
    loan = new_loan()
    loan.payout_update(loan.payout.id, AttemptStatus.SUCCEEDED, AT)
    loan.pull_events()
    return loan


def repay(loan: Loan, amount: int, at: datetime = AT) -> None:
    attempt = loan.start_repayment(uuid4(), ugx(amount), PHONE, at)
    loan.repayment_update(attempt.id, AttemptStatus.SUCCEEDED, at)


def test_a_new_loan_waits_for_its_payout() -> None:
    loan = new_loan()
    assert loan.status is LoanStatus.AWAITING_PAYOUT
    assert loan.payout.status is AttemptStatus.PENDING
    assert loan.payout.amount == ugx(95000)
    assert loan.journal == []


def test_payouts_switched_off_hold_the_payout() -> None:
    assert new_loan(enabled=False).payout.status is AttemptStatus.HELD


def test_a_verified_payout_activates_and_posts_a_balanced_entry() -> None:
    loan = new_loan()
    loan.payout_update(loan.payout.id, AttemptStatus.SUCCEEDED, AT)
    assert loan.status is LoanStatus.ACTIVE and loan.activated_at == AT
    [entry] = loan.journal
    debits = sum(line.debit.amount for line in entry.lines)
    assert debits == sum(line.credit.amount for line in entry.lines) == Decimal(110000)
    assert [type(e) for e in loan.pull_events()] == [LoanActivated]


@pytest.mark.parametrize("status", [AttemptStatus.PENDING, AttemptStatus.UNKNOWN])
def test_an_acknowledged_or_unclear_payout_does_not_activate(status: AttemptStatus) -> None:
    loan = new_loan()
    loan.payout_update(loan.payout.id, status, AT)
    assert loan.status is LoanStatus.AWAITING_PAYOUT and loan.journal == []


def test_an_unknown_payout_is_never_sent_again() -> None:
    loan = new_loan()
    loan.payout_update(loan.payout.id, AttemptStatus.UNKNOWN, AT)
    with pytest.raises(StateConflict):
        loan.release_payout(uuid4(), AT)


def test_a_failed_payout_can_be_sent_again_with_a_new_reference() -> None:
    loan = new_loan()
    first = loan.payout.id
    loan.payout_update(first, AttemptStatus.FAILED, AT)
    assert loan.status is LoanStatus.PAYOUT_FAILED
    retry = loan.release_payout(uuid4(), AT)
    assert retry.id != first and loan.status is LoanStatus.AWAITING_PAYOUT


def test_repeated_provider_news_changes_nothing() -> None:
    loan = active_loan()
    loan.payout_update(loan.payout.id, AttemptStatus.SUCCEEDED, AT)
    loan.payout_update(loan.payout.id, AttemptStatus.FAILED, AT)
    assert loan.status is LoanStatus.ACTIVE and len(loan.journal) == 1


def test_no_repayment_before_the_money_is_out() -> None:
    with pytest.raises(StateConflict):
        new_loan().start_repayment(uuid4(), ugx(1000), PHONE, AT)


def test_a_repayment_counts_only_once_the_provider_confirms() -> None:
    loan = active_loan()
    attempt = loan.start_repayment(uuid4(), ugx(20000), PHONE, AT)
    assert loan.balance == ugx(110000)
    loan.repayment_update(attempt.id, AttemptStatus.SUCCEEDED, AT)
    assert loan.balance == ugx(90000) and len(loan.journal) == 2


def test_a_failed_repayment_leaves_the_balance() -> None:
    loan = active_loan()
    attempt = loan.start_repayment(uuid4(), ugx(20000), PHONE, AT)
    loan.repayment_update(attempt.id, AttemptStatus.FAILED, AT)
    assert loan.balance == ugx(110000) and loan.open_repayment is None


@pytest.mark.parametrize("amount", [0, 110001])
def test_repayment_must_be_positive_and_at_most_the_balance(amount: int) -> None:
    with pytest.raises(InvalidLoan):
        active_loan().start_repayment(uuid4(), ugx(amount), PHONE, AT)


@pytest.mark.parametrize("amount", [1, 499])
def test_a_part_repayment_below_the_minimum_is_refused(amount: int) -> None:
    with pytest.raises(RepaymentBelowMinimum, match="at least UGX 500, or the whole balance"):
        active_loan().start_repayment(uuid4(), ugx(amount), PHONE, AT)


def test_a_part_repayment_at_the_minimum_is_accepted() -> None:
    attempt = active_loan().start_repayment(uuid4(), ugx(500), PHONE, AT)
    assert attempt.amount == ugx(500)


def test_a_balance_below_the_minimum_can_still_be_paid_off() -> None:
    loan = active_loan()
    repay(loan, 109700)
    assert loan.balance == ugx(300)
    with pytest.raises(RepaymentBelowMinimum):
        loan.start_repayment(uuid4(), ugx(200), PHONE, AT)
    repay(loan, 300)
    assert loan.status is LoanStatus.REPAID


def test_one_repayment_waits_at_a_time() -> None:
    loan = active_loan()
    loan.start_repayment(uuid4(), ugx(1000), PHONE, AT)
    with pytest.raises(StateConflict):
        loan.start_repayment(uuid4(), ugx(1000), PHONE, AT)


def test_paying_everything_on_time_closes_the_loan() -> None:
    loan = active_loan()
    repay(loan, 55000)
    repay(loan, 55000)
    assert loan.status is LoanStatus.REPAID and loan.balance == ugx(0)
    repaid = [e for e in loan.pull_events() if isinstance(e, LoanRepaid)]
    assert [e.outcome for e in repaid] == [Outcome.REPAID_ON_TIME]


def test_paying_after_the_last_due_date_is_late() -> None:
    loan = active_loan()
    repay(loan, 110000, datetime(2027, 1, 2, tzinfo=UTC))
    assert [e.outcome for e in loan.pull_events() if isinstance(e, LoanRepaid)] == [
        Outcome.REPAID_LATE
    ]


def test_overdue_follows_the_first_unpaid_instalment() -> None:
    loan = active_loan()
    assert loan.days_overdue(date(2026, 12, 1)) == 0
    assert loan.days_overdue(date(2026, 12, 4)) == 3
    assert loan.amount_due_by(date(2026, 12, 4)) == ugx(55000)
    repay(loan, 55000)
    assert loan.days_overdue(date(2026, 12, 4)) == 0


def test_unbalanced_journal_entries_are_refused() -> None:
    with pytest.raises(InvalidLoan):
        JournalEntry(
            "x",
            AT,
            "bad",
            (JournalLine("a", ugx(10), ugx(0)), JournalLine("b", ugx(0), ugx(9))),
        )


def test_terms_that_do_not_add_up_are_refused() -> None:
    bad = offer()
    object.__setattr__(bad, "total_repayable", "120000")
    with pytest.raises(InvalidLoan):
        loan_terms(bad)


def test_times_must_be_timezone_aware() -> None:
    loan = active_loan()
    with pytest.raises(Exception, match="timezone"):
        loan.start_repayment(uuid4(), ugx(1), PHONE, AT.replace(tzinfo=None) + timedelta(0))


def test_fake_provider_scenario_numbers() -> None:
    from lending.servicing.infrastructure.fake_mobile_money import FakeMobileMoney

    fake = FakeMobileMoney()
    assert fake.send("a", "+256701000991", ugx(1)) is AttemptStatus.FAILED
    assert fake.send("b", "+256701000781", ugx(1)) is AttemptStatus.PENDING
    assert fake.status("b", "payout") is AttemptStatus.PENDING
    assert fake.send("c", "+256701000123", ugx(1)) is AttemptStatus.SUCCEEDED
