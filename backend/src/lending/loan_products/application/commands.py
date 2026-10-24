"""Commands accepted by the loan products application service.

Fields are primitives so any transport can build them; amounts, rates and fee values are decimal
strings (never floats). The service converts them to domain types.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

from lending.shared.application.ports import fingerprint


@dataclass(frozen=True, slots=True)
class FeeInput:
    name: str
    kind: str  # "fixed" (amount in the product currency) or "percentage" (of principal)
    value: str


@dataclass(frozen=True, slots=True)
class TermsInput:
    currency: str
    min_amount: str
    max_amount: str
    min_term_months: int
    max_term_months: int
    annual_interest_rate: str  # percentage, e.g. "18.5" means 18.5% a year
    fees: tuple[FeeInput, ...] = ()
    repayment_frequency: str = "monthly"


class _Fingerprinted:
    __slots__ = ()

    def fingerprint(self) -> str:
        fields = asdict(self)  # type: ignore[call-overload]
        del fields["idempotency_key"]
        return fingerprint(fields)


@dataclass(frozen=True, slots=True)
class DraftVersion(_Fingerprinted):
    """Draft version 1 of a new product, or the next version of an existing one."""

    idempotency_key: str
    product_id: str
    terms: TermsInput


@dataclass(frozen=True, slots=True)
class ReviseDraft(_Fingerprinted):
    idempotency_key: str
    product_id: str
    version: int
    terms: TermsInput


@dataclass(frozen=True, slots=True)
class PublishVersion(_Fingerprinted):
    idempotency_key: str
    product_id: str
    version: int
    approval_reference: str  # e.g. the id of the signed-off policy approval document


@dataclass(frozen=True, slots=True)
class RetireVersion(_Fingerprinted):
    idempotency_key: str
    product_id: str
    version: int
    reason: str
