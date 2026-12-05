"""Test numbers (LOAN_TEST_AUTO_APPROVE) are paid out by a provider that always succeeds,
even while payouts are off; everyone else stays held. Amounts are fixtures."""

from __future__ import annotations

from lending.servicing.application.service import ServicingService
from lending.servicing.infrastructure.in_memory import InMemoryServicingStore
from lending.servicing.infrastructure.test_number_money import TestNumberMobileMoney
from lending.shared.application.security import Actor, Role
from lending.shared.domain.money import Money
from tests.servicing_support import BORROWER, PHONE, Harness, offer

ME = Actor(BORROWER, frozenset({Role.BORROWER}))
OTHER_ID = "00000000-0000-4000-8000-000000000002"
OTHER = Actor(OTHER_ID, frozenset({Role.BORROWER}))


class _NoProvider:
    def _refuse(self) -> object:
        raise RuntimeError("no mobile money provider is configured")

    def send(self, reference: str, msisdn: str, amount: Money) -> object:
        return self._refuse()

    def collect(self, reference: str, msisdn: str, amount: Money) -> object:
        return self._refuse()

    def status(self, reference: str, kind: str = "payout") -> object:
        return self._refuse()


def _service(h: Harness, test_numbers: frozenset[str]) -> ServicingService:
    return ServicingService(
        uow_factory=InMemoryServicingStore().unit_of_work,
        clock=h.clock,
        offers=h.offers,
        numbers=h.numbers,
        money=TestNumberMobileMoney(_NoProvider(), test_numbers),  # type: ignore[arg-type]
        outcomes=h.outcomes,
        payouts_enabled=False,
        test_numbers=test_numbers,
    )


def test_a_test_number_is_paid_out_while_payouts_are_off() -> None:
    h = Harness()
    h.offers.items.append(offer())
    service = _service(h, frozenset({PHONE}))

    [loan] = service.my_loans(ME)

    assert loan.status == "active" and loan.payout_status == "succeeded"


def test_other_numbers_stay_held() -> None:
    h = Harness()
    h.numbers.numbers[OTHER_ID] = "+256772999888"
    h.offers.items.append(offer(borrower_id=OTHER_ID))
    service = _service(h, frozenset({PHONE}))

    [loan] = service.my_loans(OTHER)

    assert loan.status == "awaiting_payout" and loan.payout_status == "held"


def test_a_payout_already_held_for_a_test_number_is_sent_by_the_jobs_run() -> None:
    h = Harness()
    h.offers.items.append(offer())
    store = InMemoryServicingStore()
    held = ServicingService(
        uow_factory=store.unit_of_work,
        clock=h.clock,
        offers=h.offers,
        numbers=h.numbers,
        money=_NoProvider(),  # type: ignore[arg-type]
        outcomes=h.outcomes,
        payouts_enabled=False,
    )
    assert held.my_loans(ME)[0].payout_status == "held"
    service = ServicingService(
        uow_factory=store.unit_of_work,
        clock=h.clock,
        offers=h.offers,
        numbers=h.numbers,
        money=TestNumberMobileMoney(_NoProvider(), frozenset({PHONE})),  # type: ignore[arg-type]
        outcomes=h.outcomes,
        payouts_enabled=False,
        test_numbers=frozenset({PHONE}),
    )

    service.run_due_work()

    [loan] = service.my_loans(ME)
    assert loan.status == "active" and loan.payout_status == "succeeded"


def test_a_test_number_can_repay_in_full() -> None:
    h = Harness()
    h.offers.items.append(offer())
    service = _service(h, frozenset({PHONE}))
    [loan] = service.my_loans(ME)

    after = service.repay(ME, loan.id, "110000", "key-00000001")

    assert after.status == "repaid"
