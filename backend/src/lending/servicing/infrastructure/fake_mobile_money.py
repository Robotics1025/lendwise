"""A pretend mobile money provider for development and tests. It moves no money.

Every request succeeds, as if the borrower approved it at once, except for these test numbers
(the same endings ioTec's sandbox uses), so testers can try each path from the app:

    ...991  the payment fails
    ...781  the payment stays pending

Tests can also make a number fail (`failing`) or make calls time out (`unreachable`).
Production refuses to start with it.
"""

from __future__ import annotations

import threading

from lending.servicing.domain.loan import AttemptStatus
from lending.shared.domain.money import Money


class FakeMobileMoney:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.requests: dict[str, tuple[str, str, Money]] = {}
        self.failing: set[str] = set()
        self.unreachable = False

    def _request(self, kind: str, reference: str, msisdn: str, amount: Money) -> AttemptStatus:
        if self.unreachable:
            raise TimeoutError("provider did not answer")
        with self._lock:
            self.requests.setdefault(reference, (kind, msisdn, amount))
        return self._outcome(msisdn)

    def _outcome(self, msisdn: str) -> AttemptStatus:
        if msisdn in self.failing or msisdn.endswith("991"):
            return AttemptStatus.FAILED
        if msisdn.endswith("781"):
            return AttemptStatus.PENDING
        return AttemptStatus.SUCCEEDED

    def send(self, reference: str, msisdn: str, amount: Money) -> AttemptStatus:
        return self._request("payout", reference, msisdn, amount)

    def collect(self, reference: str, msisdn: str, amount: Money) -> AttemptStatus:
        return self._request("collection", reference, msisdn, amount)

    def status(self, reference: str, kind: str = "payout") -> AttemptStatus | None:
        if self.unreachable:
            raise TimeoutError("provider did not answer")
        with self._lock:
            found = self.requests.get(reference)
        return None if found is None else self._outcome(found[1])

    def payouts(self) -> list[tuple[str, Money]]:
        return [(m, a) for kind, m, a in self.requests.values() if kind == "payout"]


class UnconfiguredMobileMoney:
    """Stands in until a real provider is connected; any call is a bug, so it fails loudly."""

    def _refuse(self) -> AttemptStatus:
        raise RuntimeError("no mobile money provider is configured")

    def send(self, reference: str, msisdn: str, amount: Money) -> AttemptStatus:
        return self._refuse()

    def collect(self, reference: str, msisdn: str, amount: Money) -> AttemptStatus:
        return self._refuse()

    def status(self, reference: str, kind: str = "payout") -> AttemptStatus | None:
        return self._refuse()
