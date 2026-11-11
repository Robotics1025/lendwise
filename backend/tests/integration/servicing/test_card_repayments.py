"""Card repayments through a hosted checkout (ADR 0017), with the fake card provider.

Every test runs against the in-memory store and PostgreSQL. Amounts are fixtures.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import timedelta

import pytest

from lending.servicing.application.errors import CardCheckoutFailed
from lending.servicing.application.ports import UnitOfWork
from lending.servicing.application.views import LoanView, PaymentView
from lending.servicing.infrastructure.card_checkout import UnconfiguredCardCheckout
from lending.servicing.infrastructure.in_memory import InMemoryServicingStore
from lending.shared.application.errors import IdempotencyConflict, InvalidRequest
from lending.shared.application.security import Actor, Role
from lending.shared.domain.money import Money
from tests.servicing_support import BORROWER, PHONE, Harness, offer

ME = Actor(BORROWER, frozenset({Role.BORROWER}))
OPS = Actor("ops-1", frozenset({Role.OPERATIONS}))


def active_loan(servicing_uow: Callable[[], UnitOfWork]) -> tuple[Harness, LoanView]:
    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    return h, loan


def card_payment(view: LoanView) -> PaymentView:
    """The newest card payment (payments are listed newest first)."""
    return next(p for p in view.payments if p.method == "card")


def pay_by_card(h: Harness, loan_id: str, key: str = "key-00000001") -> PaymentView:
    return card_payment(h.service.repay(ME, loan_id, "10000", key, method="card"))


def test_a_card_repayment_returns_a_hosted_checkout_link_and_waits(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan = active_loan(servicing_uow)
    payment = pay_by_card(h, loan.id)
    assert payment.status == "pending" and payment.pay_from is None
    assert payment.checkout_url == f"https://api.example.test/dev/card-checkout/{payment.id}"
    # The attempt id is the provider reference; no mobile money collection was asked for.
    assert list(h.cards.checkouts) == [payment.id]
    assert [r for r in h.money.requests.values() if r[0] == "collection"] == []
    customer = h.cards.checkouts[payment.id].customer
    assert customer.phone == PHONE and customer.email is None
    [after] = h.service.my_loans(ME)
    assert after.paid == "0" and card_payment(after).status == "pending"


def test_a_paid_checkout_credits_the_loan_like_mobile_money(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan = active_loan(servicing_uow)
    payment = pay_by_card(h, loan.id)
    assert h.cards.settle(payment.id, "success")
    h.service.run_due_work()
    [after] = h.service.my_loans(ME)
    assert after.paid == "10000" and after.balance == "100000"
    assert card_payment(after).status == "succeeded"
    detail = h.service.loan_detail(OPS, loan.id)
    assert [e.memo for e in detail.journal] == ["Loan paid out", "Repayment received"]


def test_a_declined_checkout_fails_and_credits_nothing(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan = active_loan(servicing_uow)
    payment = pay_by_card(h, loan.id)
    h.cards.settle(payment.id, "decline")
    after = h.service.my_loan(ME, loan.id)
    assert card_payment(after).status == "failed" and after.paid == "0"


@pytest.mark.parametrize(
    "reported", [Money.of(1000, "UGX"), Money.of(10000, "USD"), None], ids=str
)
def test_a_different_amount_or_currency_is_never_credited(
    servicing_uow: Callable[[], UnitOfWork], reported: Money | None
) -> None:
    h, loan = active_loan(servicing_uow)
    payment = pay_by_card(h, loan.id)
    h.cards.settle(payment.id, "success")
    h.cards.reported[payment.id] = reported
    h.service.run_due_work()
    after = h.service.my_loan(ME, loan.id)
    assert card_payment(after).status == "failed" and after.paid == "0"
    [flagged] = h.service.list_payments(OPS, status="failed").items
    assert flagged.reason == "amount mismatch" and flagged.method == "card"


def test_an_unpaid_checkout_expires_after_thirty_minutes(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan = active_loan(servicing_uow)
    pay_by_card(h, loan.id)
    h.clock.current += timedelta(minutes=29)
    h.service.run_due_work()
    assert card_payment(h.service.my_loan(ME, loan.id)).status == "pending"
    h.clock.current += timedelta(minutes=1)
    h.service.run_due_work()
    assert card_payment(h.service.my_loan(ME, loan.id)).status == "failed"
    [expired] = h.service.list_payments(OPS, kind="repayment").items
    assert expired.reason == "checkout expired"
    # The loan takes a new repayment once the checkout is closed.
    assert pay_by_card(h, loan.id, "key-00000002").status == "pending"


def test_a_timeout_making_the_link_is_unknown_and_answers_502(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan = active_loan(servicing_uow)
    h.cards.unreachable = True
    with pytest.raises(CardCheckoutFailed) as raised:
        h.service.repay(ME, loan.id, "10000", "key-00000001", method="card")
    assert raised.value.status_code == 502
    h.cards.unreachable = False
    after = h.service.my_loan(ME, loan.id)
    payment = card_payment(after)
    assert payment.status == "unknown" and payment.checkout_url is None and after.paid == "0"
    h.clock.current += timedelta(minutes=30)
    h.service.run_due_work()
    assert card_payment(h.service.my_loan(ME, loan.id)).status == "failed"


def test_a_refused_link_is_failed_and_answers_502(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan = active_loan(servicing_uow)
    h.cards.refusing = True
    with pytest.raises(CardCheckoutFailed):
        h.service.repay(ME, loan.id, "10000", "key-00000001", method="card")
    assert card_payment(h.service.my_loan(ME, loan.id)).status == "failed"


def test_without_a_card_provider_nothing_is_started() -> None:
    h = Harness()
    h.service._cards = UnconfiguredCardCheckout()  # noqa: SLF001 - the production stand-in
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    with pytest.raises(CardCheckoutFailed):
        h.service.repay(ME, loan.id, "10000", "key-00000001", method="card")
    [failed] = h.service.list_payments(OPS, kind="repayment").items
    assert failed.status == "failed" and failed.reason == "card payments unavailable"


def test_a_provider_outage_during_status_checks_changes_nothing(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan = active_loan(servicing_uow)
    payment = pay_by_card(h, loan.id)
    h.cards.settle(payment.id, "success")
    h.cards.unreachable = True
    h.clock.current += timedelta(hours=2)  # never expire what we could not ask about
    h.service.run_due_work()
    assert card_payment(h.service.my_loan(ME, loan.id)).status == "pending"
    h.cards.unreachable = False
    assert h.service.my_loan(ME, loan.id).paid == "10000"


def test_pay_from_and_unknown_methods_are_refused() -> None:
    h = Harness()
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    with pytest.raises(InvalidRequest, match="pay_from is only allowed with mobile_money"):
        h.service.repay(ME, loan.id, "10000", "key-00000001", "0701000123", method="card")
    with pytest.raises(InvalidRequest, match="method"):
        h.service.repay(ME, loan.id, "10000", "key-00000002", method="cheque")
    assert h.cards.checkouts == {}


def test_a_key_replays_the_same_checkout_and_not_another_method(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan = active_loan(servicing_uow)
    first = pay_by_card(h, loan.id)
    again = pay_by_card(h, loan.id)
    assert again.id == first.id and again.checkout_url == first.checkout_url
    assert len(h.cards.checkouts) == 1
    with pytest.raises(IdempotencyConflict):
        h.service.repay(ME, loan.id, "10000", "key-00000001")


def test_the_return_link_asks_the_provider_and_never_trusts_the_query(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan = active_loan(servicing_uow)
    payment = pay_by_card(h, loan.id)
    assert h.service.card_returned(payment.id) is False  # not paid yet
    h.cards.settle(payment.id, "success")
    assert h.service.card_returned(payment.id) is True
    assert h.service.my_loan(ME, loan.id).paid == "10000"
    assert h.service.card_returned("not-a-uuid") is False
    assert h.service.card_returned("00000000-0000-4000-8000-000000000999") is False


def test_older_stored_responses_read_as_mobile_money() -> None:
    h = Harness(uow_factory=InMemoryServicingStore().unit_of_work)
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    data = loan.to_json().replace(', "method": "mobile_money"', "")
    data = data.replace(', "checkout_url": null', "")
    assert '"method"' not in data and '"checkout_url"' not in data
    [payout] = LoanView.from_json(data).payments
    assert payout.method == "mobile_money" and payout.checkout_url is None
