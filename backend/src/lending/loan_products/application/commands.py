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
# value object   of the  terms
class TermsInput:
    currency: str
    min_amount: str
    max_amount: str
    term_unit: str  # "day" or "month"
    allowed_terms: tuple[int, ...]  # strictly ascending, in term_unit
    repayment_style: str  # "single" (day products) or "monthly_instalments" (month products)
    monthly_interest_rate: str  # percentage per month, e.g. "2.5" means 2.5% a month
    interest_basis: str  # "reducing" or "flat"
    fees: tuple[FeeInput, ...] = ()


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
