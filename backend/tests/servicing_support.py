"""Shared fixtures for servicing tests. Every amount is a TEST FIXTURE, not lending policy."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from lending.servicing.application.ports import AcceptedInstalment, AcceptedOffer, UnitOfWork
from lending.servicing.application.service import ServicingService
from lending.servicing.infrastructure.card_checkout import FakeCardCheckout
from lending.servicing.infrastructure.fake_mobile_money import FakeMobileMoney
from lending.servicing.infrastructure.in_memory import InMemoryServicingStore
from tests.support import FixedClock

ACCEPTED_AT = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)
BORROWER = str(UUID("00000000-0000-4000-8000-000000000001"))
PHONE = "+256772123456"


def offer(borrower_id: str = BORROWER, application_id: str | None = None) -> AcceptedOffer:
    """UGX 100,000 borrowed, 5,000 fee, 10,000 interest, two instalments of 55,000."""
    return AcceptedOffer(
        application_id=application_id or str(uuid4()),
        borrower_id=borrower_id,
        product_id="test-product",
        currency="UGX",
        principal="100000",
        amount_received="95000",
        fees="5000",
        total_interest="10000",
        total_repayable="110000",
        accepted_at=ACCEPTED_AT.isoformat(),
        instalments=(
            AcceptedInstalment(1, "2026-12-01", "55000"),
            AcceptedInstalment(2, "2027-01-01", "55000"),
        ),
    )


class Offers:
    def __init__(self) -> None:
        self.items: list[AcceptedOffer] = []

    def accepted(self, borrower_id: str | None) -> list[AcceptedOffer]:
        return [o for o in self.items if borrower_id is None or o.borrower_id == borrower_id]


class Numbers:
    def __init__(self) -> None:
        self.numbers: dict[str, str] = {BORROWER: PHONE}

    def number_for(self, borrower_id: str) -> str | None:
        return self.numbers.get(borrower_id)


class Outcomes:
    def __init__(self) -> None:
        self.closed: list[tuple[str, str, str]] = []

    def loan_closed(self, loan_id: str, borrower_id: str, outcome: str, at: datetime) -> None:
        self.closed.append((loan_id, borrower_id, outcome))


class FixedLateFee:
    """A `LateFeePolicy` with one answer for every loan (tests)."""

    def __init__(self, percent: str) -> None:
        self.percent = Decimal(percent)

    def percent_for(self, product_id: str) -> Decimal:
        return self.percent


class Harness:
    def __init__(
        self,
        *,
        payouts_enabled: bool = True,
        uow_factory: Callable[[], UnitOfWork] | None = None,
        late_fee_percent: str | None = None,
    ) -> None:
        self.clock = FixedClock(ACCEPTED_AT)
        self.offers = Offers()
        self.numbers = Numbers()
        self.money = FakeMobileMoney()
        self.outcomes = Outcomes()
        self.cards = FakeCardCheckout("https://api.example.test")
        self.service = ServicingService(
            uow_factory=uow_factory or InMemoryServicingStore().unit_of_work,
            clock=self.clock,
            offers=self.offers,
            numbers=self.numbers,
            money=self.money,
            outcomes=self.outcomes,
            payouts_enabled=payouts_enabled,
            cards=self.cards,
            late_fees=None if late_fee_percent is None else FixedLateFee(late_fee_percent),
        )
