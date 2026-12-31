"""Test numbers get a provider that always succeeds; everyone else gets the real one.

For testing on the online server with the owner's test accounts (LOAN_TEST_AUTO_APPROVE and
LOAN_TEST_SIMULATE_PAYOUT): payouts and repayments for those numbers go through the normal loan
flow, but no money moves. Testing only; clear the lists before launch.
"""

from __future__ import annotations

from lending.servicing.application.ports import MobileMoney
from lending.servicing.domain.loan import AttemptStatus
from lending.servicing.infrastructure.fake_mobile_money import FakeMobileMoney
from lending.shared.domain.money import Money


def _digits(msisdn: str) -> str:
    return msisdn.lstrip("+")


class TestNumberMobileMoney:
    __test__ = False  # not a pytest class

    def __init__(self, real: MobileMoney, numbers: frozenset[str]) -> None:
        self._real = real
        self._numbers = frozenset(_digits(n) for n in numbers)
        self._test = FakeMobileMoney()

    def is_test(self, msisdn: str) -> bool:
        return _digits(msisdn) in self._numbers

    def send(self, reference: str, msisdn: str, amount: Money) -> AttemptStatus:
        if self.is_test(msisdn):
            return self._test.send(reference, msisdn, amount)
        return self._real.send(reference, msisdn, amount)

    def collect(self, reference: str, msisdn: str, amount: Money) -> AttemptStatus:
        if self.is_test(msisdn):
            return self._test.collect(reference, msisdn, amount)
        return self._real.collect(reference, msisdn, amount)

    def status(self, reference: str, kind: str = "payout") -> AttemptStatus | None:
        known = self._test.status(reference, kind)
        if known is not None:
            return known
        try:
            return self._real.status(reference, kind)
        except Exception:
            # No real provider online: the caller sends again with the same reference,
            # which routes by number.
            return None
