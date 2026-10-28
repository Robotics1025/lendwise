"""Published integration contract of the loan products context.

Other contexts (origination, servicing, ...) consume `PublishedTerms` through an adapter wired in
`lending.main`; they never import this context's domain. Fields are primitives and decimal strings
only, so the contract can cross a process boundary unchanged. Changing a field is a breaking change
for every consumer and needs review.

Only versions that have been published (status "published" or "retired") are ever exposed here.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from lending.loan_products.domain.loan_product import ProductVersion, VersionStatus
from lending.loan_products.domain.terms import Fee, VersionTerms
from lending.shared.domain.money import Money


@dataclass(frozen=True, slots=True)
class PublishedFee:
    name: str
    kind: str  # "fixed" (amount in the product currency) or "percentage" (of principal)
    value: str  # decimal string


@dataclass(frozen=True, slots=True)
class PublishedTerms:
    product_id: str
    version: int
    status: str  # "published" or "retired"
    open_for_applications: bool
    currency: str  # ISO 4217
    min_amount: str
    max_amount: str
    term_unit: str  # "day" or "month"
    allowed_terms: tuple[int, ...]  # strictly ascending, in term_unit
    repayment_style: str  # "single" or "monthly_instalments"
    monthly_interest_rate: str  # percentage with four decimal places, e.g. "2.5000"
    annual_interest_rate: str  # twelve times the monthly rate, e.g. "30.0000"
    interest_basis: str  # "reducing" or "flat"
    fees: tuple[PublishedFee, ...]
    approval_reference: str
    published_at: str  # ISO 8601, UTC

    @classmethod
    def of(cls, product_id: str, version: ProductVersion) -> PublishedTerms:
        if version.status is VersionStatus.DRAFT or version.approval is None:
            raise ValueError("drafts are not part of the published contract")
        terms: VersionTerms = version.terms
        return cls(
            product_id=product_id,
            version=version.number,
            status=version.status.value,
            open_for_applications=version.open_for_applications,
            currency=terms.currency,
            min_amount=decimal_str(terms.min_amount),
            max_amount=decimal_str(terms.max_amount),
            term_unit=terms.term_unit.value,
            allowed_terms=terms.allowed_terms,
            repayment_style=terms.repayment_style.value,
            monthly_interest_rate=decimal_str(terms.monthly_interest_rate),
            annual_interest_rate=decimal_str(terms.annual_interest_rate),
            interest_basis=terms.interest_basis.value,
            fees=tuple(published_fee(fee) for fee in terms.fees),
            approval_reference=version.approval.reference,
            published_at=version.approval.approved_at.isoformat(),
        )


def decimal_str(value: Money | Decimal) -> str:
    amount = value.amount if isinstance(value, Money) else value
    return f"{amount:f}"


def published_fee(fee: Fee) -> PublishedFee:
    return PublishedFee(name=fee.name, kind=fee.kind.value, value=decimal_str(fee.value))
