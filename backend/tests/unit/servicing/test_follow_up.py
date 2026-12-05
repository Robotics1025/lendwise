"""Collections follow-up rules (ADR 0031). Amounts are TEST FIXTURES, not lending policy."""

from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any
from uuid import uuid4

import pytest

from lending.servicing.domain.follow_up import (
    Channel,
    FollowUp,
    InvalidFollowUp,
    Outcome,
    Promise,
    PromiseState,
    Reason,
)
from lending.shared.domain.money import Money

AT = datetime(2026, 12, 11, 9, 0, tzinfo=UTC)


def record(**overrides: Any) -> FollowUp:
    args: dict[str, Any] = {
        "id": uuid4(),
        "loan_id": uuid4(),
        "author_id": "officer-1",
        "author_name": "Officer",
        "at": AT,
        "channel": Channel.CALL,
        "outcome": Outcome.REACHED,
        "reason": Reason.WAITING_FOR_INCOME,
        "note": "  Will pay on Friday  ",
        "promise": Promise(Money.of(20000, "UGX"), date(2026, 12, 13)),
        "loan_currency": "UGX",
    }
    args.update(overrides)
    return FollowUp.record(**args)


def test_a_call_with_a_reason_and_promise() -> None:
    f = record()
    assert f.note == "Will pay on Friday"
    assert f.promise is not None and f.promise.by == date(2026, 12, 13)


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        ({"outcome": None}, "reached"),
        ({"channel": Channel.NOTE}, "no call outcome"),
        ({"outcome": Outcome.NO_ANSWER}, "reached"),
        ({"promise": Promise(Money.of(20000, "KES"), date(2026, 12, 13))}, "currency"),
        ({"promise": Promise(Money.of(0, "UGX"), date(2026, 12, 13))}, "more than zero"),
        ({"promise": Promise(Money.of(5, "UGX"), date(2026, 12, 10))}, "past"),
        ({"note": "x" * 1001}, "1000"),
        ({"at": datetime(2026, 12, 11, 9, 0)}, "timezone"),  # noqa: DTZ001
        (
            {
                "channel": Channel.NOTE,
                "outcome": None,
                "reason": None,
                "promise": None,
                "note": " ",
            },
            "write what happened",
        ),
    ],
)
def test_bad_follow_ups_are_refused(overrides: dict[str, Any], message: str) -> None:
    with pytest.raises(InvalidFollowUp, match=message):
        record(**overrides)


def test_no_answer_is_enough_on_its_own() -> None:
    f = record(outcome=Outcome.NO_ANSWER, reason=None, promise=None, note="")
    assert f.outcome is Outcome.NO_ANSWER


def test_a_promise_is_waiting_kept_or_broken() -> None:
    p = Promise(Money.of(20000, "UGX"), date(2026, 12, 13))
    assert p.state(Money.of(5000, "UGX"), date(2026, 12, 13)) is PromiseState.WAITING
    assert p.state(Money.of(20000, "UGX"), date(2026, 12, 20)) is PromiseState.KEPT
    assert p.state(Money.of(5000, "UGX"), date(2026, 12, 14)) is PromiseState.BROKEN
