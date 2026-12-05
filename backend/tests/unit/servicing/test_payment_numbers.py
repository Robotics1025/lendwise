"""New payouts and repayments go only to MTN or Airtel Uganda numbers (ADR 0022)."""

from __future__ import annotations

from uuid import uuid4

import pytest

from lending.servicing.application.service import loan_terms
from lending.servicing.domain.loan import InvalidLoan, Loan
from tests.servicing_support import BORROWER, offer
from tests.unit.servicing.test_loan import AT, active_loan, ugx


def open_loan(msisdn: str) -> Loan:
    return Loan.open(
        id=uuid4(),
        borrower_id=BORROWER,
        terms=loan_terms(offer()),
        payout_id=uuid4(),
        msisdn=msisdn,
        payouts_enabled=True,
        at=AT,
    )


@pytest.mark.parametrize("bad", ["", "12", "+256712123456", "+1555123456"])
def test_a_payout_goes_only_to_an_mtn_or_airtel_number(bad: str) -> None:
    with pytest.raises(InvalidLoan, match="payment number"):
        open_loan(bad)


def test_payment_numbers_are_stored_in_one_form() -> None:
    assert open_loan("256772123456").payout.msisdn == "+256772123456"


def test_a_repayment_number_is_checked_too() -> None:
    with pytest.raises(InvalidLoan, match="payment number"):
        active_loan().start_repayment(uuid4(), ugx(1000), "0712123456", AT)
    attempt = active_loan().start_repayment(uuid4(), ugx(1000), "0701000123", AT)
    assert attempt.msisdn == "+256701000123"
