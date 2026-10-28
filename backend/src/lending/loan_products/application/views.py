"""Read models returned by the loan products application service."""

from __future__ import annotations

import json
from collections.abc import Iterable
from dataclasses import asdict, dataclass
from typing import Any

from lending.loan_products.application.contracts import (
    PublishedFee,
    PublishedTerms,
    decimal_str,
    published_fee,
)
from lending.loan_products.domain.loan_product import ProductVersion
from lending.loan_products.domain.terms import VersionTerms


@dataclass(frozen=True, slots=True)
class TermsView:
    currency: str
    min_amount: str
    max_amount: str
    term_unit: str
    allowed_terms: tuple[int, ...]
    repayment_style: str
    monthly_interest_rate: str
    annual_interest_rate: str
    interest_basis: str
    fees: tuple[PublishedFee, ...]

    @classmethod
    def of(cls, terms: VersionTerms) -> TermsView:
        return cls(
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
        )

    @classmethod
    def from_dict(cls, fields: dict[str, Any]) -> TermsView:
        fees = tuple(PublishedFee(**fee) for fee in fields.pop("fees"))
        allowed_terms = tuple(fields.pop("allowed_terms"))
        return cls(**fields, fees=fees, allowed_terms=allowed_terms)


@dataclass(frozen=True, slots=True)
class ApprovalView:
    approver_id: str
    reference: str
    approved_at: str


@dataclass(frozen=True, slots=True)
class RetirementView:
    actor_id: str
    reason: str
    retired_at: str


@dataclass(frozen=True, slots=True)
class VersionView:
    product_id: str
    version: int
    status: str
    open_for_applications: bool
    terms: TermsView
    drafted_by: str
    drafted_at: str
    authors: tuple[str, ...]
    last_edited_at: str
    approval: ApprovalView | None
    retirement: RetirementView | None

    @classmethod
    def of(cls, product_id: str, version: ProductVersion) -> VersionView:
        approval, retirement = version.approval, version.retirement
        return cls(
            product_id=product_id,
            version=version.number,
            status=version.status.value,
            open_for_applications=version.open_for_applications,
            terms=TermsView.of(version.terms),
            drafted_by=version.drafted_by,
            drafted_at=version.drafted_at.isoformat(),
            authors=tuple(sorted(version.authors)),
            last_edited_at=version.last_edited_at.isoformat(),
            approval=None
            if approval is None
            else ApprovalView(
                approver_id=approval.approver_id,
                reference=approval.reference,
                approved_at=approval.approved_at.isoformat(),
            ),
            retirement=None
            if retirement is None
            else RetirementView(
                actor_id=retirement.actor_id,
                reason=retirement.reason,
                retired_at=retirement.retired_at.isoformat(),
            ),
        )

    def to_json(self) -> str:
        return json.dumps(asdict(self), sort_keys=True)

    @classmethod
    def from_json(cls, raw: str) -> VersionView:
        fields = json.loads(raw)
        approval = fields.pop("approval")
        retirement = fields.pop("retirement")
        return cls(
            **fields
            | {
                "terms": TermsView.from_dict(fields["terms"]),
                "authors": tuple(fields["authors"]),
                "approval": None if approval is None else ApprovalView(**approval),
                "retirement": None if retirement is None else RetirementView(**retirement),
            }
        )


@dataclass(frozen=True, slots=True)
class ProductView:
    product_id: str
    versions: tuple[VersionView, ...]

    @classmethod
    def of(cls, product_id: str, versions: Iterable[ProductVersion]) -> ProductView:
        return cls(product_id, tuple(VersionView.of(product_id, v) for v in versions))


@dataclass(frozen=True, slots=True)
class PublishedProductView:
    """A version open for applications, as shown to the public (API contract `PublishedProduct`)."""

    product_id: str
    version: int
    currency: str
    min_amount: str
    max_amount: str
    term_unit: str
    allowed_terms: tuple[int, ...]
    repayment_style: str
    monthly_interest_rate: str
    annual_interest_rate: str
    interest_basis: str
    fees: tuple[PublishedFee, ...]
    published_at: str

    @classmethod
    def of(cls, terms: PublishedTerms) -> PublishedProductView:
        return cls(
            product_id=terms.product_id,
            version=terms.version,
            currency=terms.currency,
            min_amount=terms.min_amount,
            max_amount=terms.max_amount,
            term_unit=terms.term_unit,
            allowed_terms=terms.allowed_terms,
            repayment_style=terms.repayment_style,
            monthly_interest_rate=terms.monthly_interest_rate,
            annual_interest_rate=terms.annual_interest_rate,
            interest_basis=terms.interest_basis,
            fees=terms.fees,
            published_at=terms.published_at,
        )
