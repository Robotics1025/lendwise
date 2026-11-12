"""Card checkout adapters that move no money: a fake for development and tests, and a stand-in
for when no card provider is configured (ADR 0017). Flutterwave's is in `flutterwave.py`.
"""

from __future__ import annotations

import threading
from dataclasses import dataclass

from lending.servicing.application.ports import (
    CardCustomer,
    CheckoutRefused,
    CheckoutUnavailable,
)
from lending.servicing.domain.loan import AttemptStatus
from lending.shared.domain.money import Money

DEFAULT_PUBLIC_API_URL = "http://127.0.0.1:8019"
OUTCOMES = {"success": AttemptStatus.SUCCEEDED, "decline": AttemptStatus.FAILED}


@dataclass
class _Checkout:
    amount: Money
    customer: CardCustomer
    status: AttemptStatus = AttemptStatus.PENDING


class FakeCardCheckout:
    """Pretend hosted checkout. Its page is the development route `/dev/card-checkout/{ref}`,
    where a tester pays with a test card or declines (`settle`). Nothing is charged.

    Tests can make calls time out (`unreachable`), make the provider refuse (`refusing`), or
    make it report a different amount than was asked (`reported`).
    """

    def __init__(self, public_api_url: str | None = None) -> None:
        self._base = (public_api_url or DEFAULT_PUBLIC_API_URL).rstrip("/")
        self._lock = threading.Lock()
        self.checkouts: dict[str, _Checkout] = {}
        self.reported: dict[str, Money | None] = {}
        self.unreachable = False
        self.refusing = False

    def start(self, reference: str, amount: Money, customer: CardCustomer) -> str:
        if self.unreachable:
            raise TimeoutError("card provider did not answer")
        if self.refusing:
            raise CheckoutRefused("the card provider refused the checkout")
        with self._lock:
            self.checkouts.setdefault(reference, _Checkout(amount, customer))
        return f"{self._base}/dev/card-checkout/{reference}"

    def status(self, reference: str) -> tuple[AttemptStatus, Money | None]:
        if self.unreachable:
            raise TimeoutError("card provider did not answer")
        with self._lock:
            found = self.checkouts.get(reference)
        if found is None or found.status is AttemptStatus.PENDING:
            return AttemptStatus.PENDING, None
        reported = self.reported.get(reference, found.amount)
        return found.status, reported

    # --- Used by the development checkout page ---------------------------------------------

    def amount(self, reference: str) -> Money | None:
        with self._lock:
            found = self.checkouts.get(reference)
        return None if found is None else found.amount

    def settle(self, reference: str, outcome: str) -> bool:
        """Pay (`success`) or decline (`decline`) a pending checkout; False if there is none."""
        status = OUTCOMES.get(outcome)
        with self._lock:
            found = self.checkouts.get(reference)
            if status is None or found is None or found.status is not AttemptStatus.PENDING:
                return False
            found.status = status
        return True


class UnconfiguredCardCheckout:
    """Stands in until a card provider is connected; every call says so clearly."""

    def start(self, reference: str, amount: Money, customer: CardCustomer) -> str:
        raise CheckoutUnavailable("card payments are not configured")

    def status(self, reference: str) -> tuple[AttemptStatus, Money | None]:
        raise CheckoutUnavailable("card payments are not configured")
