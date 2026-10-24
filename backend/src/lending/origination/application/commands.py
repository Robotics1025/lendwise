"""Commands accepted by the origination application service.

Fields are primitives so any transport can build them; the service converts to domain types.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

from lending.shared.application.ports import fingerprint


@dataclass(frozen=True, slots=True)
class SubmitApplication:
    idempotency_key: str
    borrower_id: str
    product_id: str
    product_version: int
    amount: str
    currency: str
    term_months: int

    def fingerprint(self) -> str:
        fields = asdict(self)
        del fields["idempotency_key"]
        return fingerprint(fields)


@dataclass(frozen=True, slots=True)
class DecideApplication:
    idempotency_key: str
    application_id: str
    outcome: str
    reason: str

    def fingerprint(self) -> str:
        fields = asdict(self)
        del fields["idempotency_key"]
        return fingerprint(fields)


@dataclass(frozen=True, slots=True)
class QuoteLoan:
    """A non-binding price for an amount and term under one product version."""

    product_id: str
    product_version: int
    amount: str
    term_months: int
