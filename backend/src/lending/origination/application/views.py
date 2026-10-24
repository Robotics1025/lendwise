"""Read models returned by the origination application service."""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass

from lending.origination.domain.loan_application import LoanApplication
from lending.origination.domain.quote import Quote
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
class DecisionView:
    outcome: str
    actor_id: str
    reason: str
    decided_at: str


@dataclass(frozen=True, slots=True)
class ApplicationView:
    id: str
    borrower_id: str
    product_id: str
    product_version: int
    amount: str
    currency: str
    term_months: int
    status: str
    submitted_at: str
    decision: DecisionView | None

    @classmethod
    def of(cls, application: LoanApplication) -> ApplicationView:
        decision = application.decision
        return cls(
            id=str(application.id),
            borrower_id=application.borrower_id,
            product_id=application.product_id,
            product_version=application.product_version,
            amount=f"{application.amount.amount:f}",
            currency=application.amount.currency,
            term_months=application.term_months,
            status=application.status.value,
            submitted_at=application.submitted_at.isoformat(),
            decision=None
            if decision is None
            else DecisionView(
                outcome=decision.outcome.value,
                actor_id=decision.actor_id,
                reason=decision.reason,
                decided_at=decision.decided_at.isoformat(),
            ),
        )

    def to_json(self) -> str:
        return json.dumps(asdict(self), sort_keys=True)

    @classmethod
    def from_json(cls, raw: str) -> ApplicationView:
        fields = json.loads(raw)
        decision = fields.pop("decision")
        return cls(**fields, decision=None if decision is None else DecisionView(**decision))
