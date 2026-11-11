"""Card repayments on the loan aggregate (ADR 0017). Amounts are test fixtures."""

from __future__ import annotations

from datetime import timedelta
from uuid import uuid4

import pytest

from lending.servicing.domain.loan import (
    CARD,
    CARD_CHECKOUT_EXPIRY,
    MOBILE_MONEY,
    AttemptStatus,
    InvalidLoan,
    RepaymentFlagged,
    RepaymentReceived,
)
from lending.shared.domain.model import StateConflict
from tests.servicing_support import ACCEPTED_AT, PHONE
from tests.unit.servicing.test_loan import active_loan, ugx

AT = ACCEPTED_AT
URL = "https://checkout.example.test/pay/abc"


def test_a_card_repayment_has_no_number_and_waits_for_its_checkout() -> None:
    loan = active_loan()
    attempt = loan.start_repayment(uuid4(), ugx(10000), "", AT, method=CARD)
    assert attempt.method == CARD and attempt.status is AttemptStatus.PENDING
    assert attempt.checkout_url is None
    loan.checkout_ready(attempt.id, URL, AT)
    assert attempt.checkout_url == URL
    loan.checkout_ready(attempt.id, "https://other.example.test", AT)
    assert attempt.checkout_url == URL  # the first link stays


def test_method_and_number_must_agree() -> None:
    loan = active_loan()
    with pytest.raises(InvalidLoan):
        loan.start_repayment(uuid4(), ugx(10000), PHONE, AT, method=CARD)
    with pytest.raises(InvalidLoan):
        loan.start_repayment(uuid4(), ugx(10000), "", AT, method=MOBILE_MONEY)
    with pytest.raises(InvalidLoan):
        loan.start_repayment(uuid4(), ugx(10000), PHONE, AT, method="cheque")


def test_a_confirmed_card_payment_posts_the_same_entry_as_mobile_money() -> None:
    loan = active_loan()
    attempt = loan.start_repayment(uuid4(), ugx(10000), "", AT, method=CARD)
    loan.repayment_update(attempt.id, AttemptStatus.SUCCEEDED, AT)
    assert loan.paid == ugx(10000)
    entry = loan.journal[-1]
    assert entry.id == f"{attempt.id}:repayment"
    assert [(x.account, x.debit, x.credit) for x in entry.lines] == [
        ("mobile_money_float", ugx(10000), ugx(0)),
        ("loans_receivable", ugx(0), ugx(10000)),
    ]
    assert any(isinstance(e, RepaymentReceived) for e in loan.pull_events())


def test_an_open_card_checkout_blocks_another_repayment() -> None:
    loan = active_loan()
    loan.start_repayment(uuid4(), ugx(10000), "", AT, method=CARD)
    with pytest.raises(StateConflict):
        loan.start_repayment(uuid4(), ugx(10000), PHONE, AT)


def test_a_failure_keeps_its_reason() -> None:
    loan = active_loan()
    attempt = loan.start_repayment(uuid4(), ugx(10000), "", AT, method=CARD)
    loan.repayment_update(attempt.id, AttemptStatus.FAILED, AT, reason="checkout expired")
    assert attempt.status is AttemptStatus.FAILED and attempt.reason == "checkout expired"
    assert loan.paid == ugx(0)


def test_a_flagged_repayment_fails_credits_nothing_and_says_so() -> None:
    loan = active_loan()
    attempt = loan.start_repayment(uuid4(), ugx(10000), "", AT, method=CARD)
    loan.flag_repayment(attempt.id, "amount mismatch", AT)
    assert attempt.status is AttemptStatus.FAILED and attempt.reason == "amount mismatch"
    assert loan.paid == ugx(0) and len(loan.journal) == 1  # only the disbursement
    [event] = loan.pull_events()
    assert isinstance(event, RepaymentFlagged) and event.payment_id == attempt.id
    loan.flag_repayment(attempt.id, "again", AT)
    assert loan.pull_events() == [] and attempt.reason == "amount mismatch"


def test_card_checkouts_expire_after_thirty_minutes() -> None:
    loan = active_loan()
    attempt = loan.start_repayment(uuid4(), ugx(10000), "", AT, method=CARD)
    assert CARD_CHECKOUT_EXPIRY == timedelta(minutes=30)
    assert not attempt.checkout_expired(AT + timedelta(minutes=29, seconds=59))
    assert attempt.checkout_expired(AT + timedelta(minutes=30))
    mobile = active_loan().start_repayment(uuid4(), ugx(10000), PHONE, AT)
    assert not mobile.checkout_expired(AT + timedelta(days=1))
