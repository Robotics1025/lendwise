"""Read models returned by the origination application service."""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass

from lending.origination.domain.loan_application import LoanApplication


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
