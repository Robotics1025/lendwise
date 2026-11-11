"""Repaying from a number the borrower chooses (ADR 0015). Amounts are fixtures."""

from __future__ import annotations

from collections.abc import Callable

import pytest

from lending.servicing.application.ports import UnitOfWork
from lending.servicing.application.views import LoanView
from lending.shared.application.errors import IdempotencyConflict
from lending.shared.application.security import Actor, Role
from lending.shared.domain.mobile_money import UnsupportedNumber
from tests.servicing_support import BORROWER, PHONE, Harness, offer

ME = Actor(BORROWER, frozenset({Role.BORROWER}))


def active_loan(servicing_uow: Callable[[], UnitOfWork]) -> tuple[Harness, LoanView]:
    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    return h, loan


def collections(h: Harness) -> list[str]:
    return [msisdn for kind, msisdn, _ in h.money.requests.values() if kind == "collection"]


def test_the_collection_goes_to_the_chosen_number(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan = active_loan(servicing_uow)
    after = h.service.repay(ME, loan.id, "10000", "key-00000001", pay_from="0701000123")
    assert collections(h) == ["+256701000123"]
    [payment] = [p for p in after.payments if p.kind == "repayment"]
    assert payment.pay_from == "+256701000123" and payment.status == "succeeded"
    assert after.paid == "10000" and after.pay_to == PHONE


def test_without_a_chosen_number_the_loan_number_pays(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan = active_loan(servicing_uow)
    after = h.service.repay(ME, loan.id, "10000", "key-00000001")
    assert collections(h) == [PHONE]
    by_kind = {p.kind: p for p in after.payments}
    assert by_kind["repayment"].pay_from == PHONE
    assert by_kind["payout"].pay_from is None


def test_only_mtn_and_airtel_numbers_pay(servicing_uow: Callable[[], UnitOfWork]) -> None:
    h, loan = active_loan(servicing_uow)
    with pytest.raises(UnsupportedNumber, match="only MTN and Airtel"):
        h.service.repay(ME, loan.id, "10000", "key-00000001", pay_from="0712000123")
    with pytest.raises(UnsupportedNumber):
        h.service.repay(ME, loan.id, "10000", "key-00000002", pay_from="12345")
    assert collections(h) == []
    # A refused number used no key: the same key works for a valid request.
    assert h.service.repay(ME, loan.id, "10000", "key-00000001").paid == "10000"


def test_the_fake_provider_test_numbers_apply_to_the_chosen_number(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan = active_loan(servicing_uow)
    failed = h.service.repay(ME, loan.id, "10000", "key-00000001", pay_from="0772000991")
    assert [p.status for p in failed.payments if p.kind == "repayment"] == ["failed"]
    pending = h.service.repay(ME, loan.id, "10000", "key-00000002", pay_from="0772000781")
    statuses = sorted(p.status for p in pending.payments if p.kind == "repayment")
    assert statuses == ["failed", "pending"] and pending.paid == "0"


def test_a_key_replays_only_with_the_same_number(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan = active_loan(servicing_uow)
    h.service.repay(ME, loan.id, "10000", "key-00000001", pay_from="0701000123")
    again = h.service.repay(ME, loan.id, "10000", "key-00000001", pay_from="+256701000123")
    assert again.paid == "10000" and len(collections(h)) == 1
    with pytest.raises(IdempotencyConflict):
        h.service.repay(ME, loan.id, "10000", "key-00000001", pay_from="0782000123")
    with pytest.raises(IdempotencyConflict):
        h.service.repay(ME, loan.id, "10000", "key-00000001")


def test_a_timeout_on_the_chosen_number_is_unknown_then_reconciled(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan = active_loan(servicing_uow)
    h.money.unreachable = True
    after = h.service.repay(ME, loan.id, "10000", "key-00000001", pay_from="0701000123")
    [payment] = [p for p in after.payments if p.kind == "repayment"]
    assert payment.status == "unknown" and payment.pay_from == "+256701000123"
    h.money.unreachable = False
    h.service.run_due_work()
    [loan_after] = h.service.my_loans(ME)
    assert loan_after.paid == "10000" and collections(h) == ["+256701000123"]
