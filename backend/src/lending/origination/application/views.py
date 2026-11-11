"""Read models returned by the origination application service."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from lending.origination.domain.applicant import ApplicantProfile
from lending.origination.domain.loan_application import Decision, LoanApplication
from lending.origination.domain.offer import Offer
from lending.origination.domain.quote import Quote
from lending.shared.application.serialization import from_primitive, omit_if_none, to_primitive
from lending.shared.domain.money import Money


def money_str(value: Money) -> str:
    return f"{value.amount:f}"


@dataclass(frozen=True, slots=True)
class InstalmentView:
    number: int
    due_date: str
    principal: str
    interest: str
    amount: str


@dataclass(frozen=True, slots=True)
class FeeChargeView:
    name: str
    amount: str


@dataclass(frozen=True, slots=True)
class QuoteView:
    product_id: str
    product_version: int
    currency: str
    principal: str
    term: int
    term_unit: str
    amount_received: str
    fees: tuple[FeeChargeView, ...]
    total_interest: str
    total_repayable: str
    total_cost_of_credit: str
    monthly_interest_rate: str
    annual_interest_rate: str
    interest_basis: str
    first_due_date: str
    instalments: tuple[InstalmentView, ...]
    quoted_at: str

    @classmethod
    def of(cls, quote: Quote) -> QuoteView:
        return cls(
            product_id=quote.product_id,
            product_version=quote.product_version,
            currency=quote.currency,
            principal=money_str(quote.principal),
            term=quote.term,
            term_unit=quote.term_unit,
            amount_received=money_str(quote.amount_received),
            fees=tuple(FeeChargeView(f.name, money_str(f.amount)) for f in quote.fees),
            total_interest=money_str(quote.total_interest),
            total_repayable=money_str(quote.total_repayable),
            total_cost_of_credit=money_str(quote.total_cost_of_credit),
            monthly_interest_rate=f"{quote.monthly_interest_rate:f}",
            annual_interest_rate=f"{quote.annual_interest_rate:f}",
            interest_basis=quote.interest_basis,
            first_due_date=quote.first_due_date.isoformat(),
            instalments=tuple(
                InstalmentView(
                    number=i.number,
                    due_date=i.due_date.isoformat(),
                    principal=money_str(i.principal),
                    interest=money_str(i.interest),
                    amount=money_str(i.amount),
                )
                for i in quote.instalments
            ),
            quoted_at=quote.quoted_at.isoformat(),
        )


@dataclass(frozen=True, slots=True)
class ApplicantView:
    nin: str
    date_of_birth: str
    mobile_money_number: str
    income_source: str | None  # None: not asked (ADR 0014)
    monthly_income: str | None
    existing_loans: str | None
    purpose: str
    weekly_affordable_repayment: str | None

    @classmethod
    def of(cls, profile: ApplicantProfile) -> ApplicantView:
        def amount(value: Money | None) -> str | None:
            return None if value is None else money_str(value)

        return cls(
            nin=profile.nin,
            date_of_birth=profile.date_of_birth.isoformat(),
            mobile_money_number=profile.mobile_money_number,
            income_source=None if profile.income_source is None else profile.income_source.value,
            monthly_income=amount(profile.monthly_income),
            existing_loans=amount(profile.existing_loans),
            purpose=profile.purpose,
            weekly_affordable_repayment=amount(profile.weekly_affordable_repayment),
        )


@dataclass(frozen=True, slots=True)
class DecisionView:
    """`actor_id` and `note` are staff-only; borrower responses leave them out entirely."""

    outcome: str
    reason_codes: tuple[str, ...]
    decided_at: str
    actor_id: str | None = omit_if_none()
    note: str | None = omit_if_none()

    @classmethod
    def of(cls, decision: Decision, *, staff: bool) -> DecisionView:
        return cls(
            outcome=decision.outcome.value,
            reason_codes=decision.reason_codes,
            decided_at=decision.decided_at.isoformat(),
            actor_id=decision.actor_id if staff else None,
            note=decision.note if staff else None,
        )


@dataclass(frozen=True, slots=True)
class OfferView:
    quote: QuoteView
    issued_at: str
    expires_at: str
    accepted_at: str | None
    confirmation_text_required: str

    @classmethod
    def of(cls, offer: Offer, accepted_at: str | None) -> OfferView:
        return cls(
            quote=QuoteView.of(offer.quote),
            issued_at=offer.issued_at.isoformat(),
            expires_at=offer.expires_at.isoformat(),
            accepted_at=accepted_at,
            confirmation_text_required=offer.confirmation_text_required,
        )


@dataclass(frozen=True, slots=True)
class ApplicationView:
    """API contract `ApplicationView`. Built for one audience: staff, or the borrower."""

    id: str
    borrower_id: str
    product_id: str
    product_version: int
    amount: str
    currency: str
    term: int
    term_unit: str
    status: str
    submitted_at: str
    sla_due_at: str
    assignee_id: str | None
    applicant: ApplicantView | None
    decision: DecisionView | None
    offer: OfferView | None

    @classmethod
    def of(
        cls, application: LoanApplication, *, staff: bool, include_applicant: bool = True
    ) -> ApplicationView:
        decision, offer, acceptance = (
            application.decision,
            application.offer,
            application.acceptance,
        )
        applicant = application.applicant if include_applicant else None
        return cls(
            id=str(application.id),
            borrower_id=application.borrower_id,
            product_id=application.product_id,
            product_version=application.product_version,
            amount=money_str(application.amount),
            currency=application.amount.currency,
            term=application.term,
            term_unit=application.term_unit,
            status=application.status.value,
            submitted_at=application.submitted_at.isoformat(),
            sla_due_at=application.sla_due_at.isoformat(),
            assignee_id=application.assignee_id,
            applicant=None if applicant is None else ApplicantView.of(applicant),
            decision=None if decision is None else DecisionView.of(decision, staff=staff),
            offer=None
            if offer is None
            else OfferView.of(
                offer, None if acceptance is None else acceptance.accepted_at.isoformat()
            ),
        )

    def to_dict(self) -> dict[str, Any]:
        return dict(to_primitive(self))

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), sort_keys=True)

    @classmethod
    def from_json(cls, raw: str) -> ApplicationView:
        return from_primitive(cls, json.loads(raw))


@dataclass(frozen=True, slots=True)
class ApplicationPage:
    """API contract `Page<ApplicationView>`."""

    items: tuple[ApplicationView, ...]
    next_cursor: str | None

    def to_dict(self) -> dict[str, Any]:
        return dict(to_primitive(self))


@dataclass(frozen=True, slots=True)
class ActivityItemView:
    event_type: str
    occurred_at: str
    actor_id: str | None
    summary: str


@dataclass(frozen=True, slots=True)
class ReasonCodeView:
    code: str
    label: str
    borrower_text: str
    outcome: str


@dataclass(frozen=True, slots=True)
class DayCount:
    date: str
    count: int


@dataclass(frozen=True, slots=True)
class MetricsView:
    open_applications: int
    sla_breaches: int
    approval_rate_30d: str | None  # percentage, one decimal place, e.g. "66.7"
    median_hours_to_decision_30d: str | None
    p90_hours_to_decision_30d: str | None
    submitted_per_day: tuple[DayCount, ...]
