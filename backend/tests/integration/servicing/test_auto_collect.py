"""ADR 0028: a missed weekly payment is prompted for automatically. Amounts are fixtures."""

from __future__ import annotations

from datetime import UTC, datetime

from lending.servicing.application.service import ServicingService
from lending.servicing.infrastructure.in_memory import InMemoryServicingStore
from lending.shared.application.security import Actor, Role
from tests.servicing_support import BORROWER, Harness, offer

ME = Actor(BORROWER, frozenset({Role.BORROWER}))
# The first instalment (55,000) falls due on 2026-12-01; these are Kampala 10:00 (07:00 UTC).
DAY_AFTER = datetime(2026, 12, 2, 7, 0, tzinfo=UTC)


def _service(h: Harness, *, auto_collect: bool = True) -> ServicingService:
    return ServicingService(
        uow_factory=InMemoryServicingStore().unit_of_work,
        clock=h.clock,
        offers=h.offers,
        numbers=h.numbers,
        money=h.money,
        outcomes=h.outcomes,
        payouts_enabled=True,
        auto_collect=auto_collect,
    )


def _active(h: Harness, service: ServicingService) -> str:
    h.offers.items.append(offer())
    [loan] = service.my_loans(ME)
    assert loan.status == "active"
    return loan.id


def test_a_missed_payment_is_prompted_for_the_day_after_it_fell_due() -> None:
    h = Harness()
    service = _service(h)
    _active(h, service)
    h.clock.current = DAY_AFTER

    assert service.collect_missed_payments() == 1

    [loan] = service.my_loans(ME)
    assert loan.paid == "55000"
    collections = [r for r in h.money.requests.values() if r[0] == "collection"]
    assert len(collections) == 1 and collections[0][2].amount == 55000


def test_only_one_prompt_a_day() -> None:
    h = Harness()
    service = _service(h)
    _active(h, service)
    h.money.failing.add("+256772123456")
    h.clock.current = DAY_AFTER

    service.collect_missed_payments()
    assert service.collect_missed_payments() == 0


def test_nothing_is_prompted_before_a_payment_falls_due() -> None:
    h = Harness()
    service = _service(h)
    _active(h, service)

    assert service.collect_missed_payments() == 0


def test_off_unless_switched_on() -> None:
    h = Harness()
    service = _service(h, auto_collect=False)
    _active(h, service)
    h.clock.current = DAY_AFTER

    assert service.collect_missed_payments() == 0


def test_no_prompts_at_night() -> None:
    h = Harness()
    service = _service(h)
    _active(h, service)
    h.clock.current = datetime(2026, 12, 2, 20, 0, tzinfo=UTC)

    assert service.collect_missed_payments() == 0
