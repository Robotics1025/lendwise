"""LoanApplication aggregate. See ADR 0005 and work item ORIG-001."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from uuid import UUID

from lending.origination.domain.events import (
    ApplicationRejected,
    ApplicationSubmitted,
    LoanApproved,
)
from lending.shared.domain.model import AggregateRoot, DomainError, StateConflict, require_utc
from lending.shared.domain.money import Money


class InvalidApplication(DomainError):
    pass


class SelfDecisionNotAllowed(DomainError):
    pass


class ApplicationStatus(StrEnum):
    SUBMITTED = "submitted"
    APPROVED = "approved"
    REJECTED = "rejected"


class DecisionOutcome(StrEnum):
    APPROVE = "approve"
    REJECT = "reject"


_STATUS_BY_OUTCOME = {
    DecisionOutcome.APPROVE: ApplicationStatus.APPROVED,
    DecisionOutcome.REJECT: ApplicationStatus.REJECTED,
}


@dataclass(frozen=True, slots=True)
class ProductTerms:
    """Origination's snapshot of one loan product version. Owned by the loan products context."""

    product_id: str
    version: int
    min_amount: Money
    max_amount: Money
    min_term_months: int
    max_term_months: int
    open_for_applications: bool

    def __post_init__(self) -> None:
        if not self.product_id or self.version < 1:
            raise DomainError("product id and a positive version are required")
        if self.min_amount.currency != self.max_amount.currency:
            raise DomainError("product amount bounds must share one currency")
        if not self.min_amount.is_positive() or self.min_amount > self.max_amount:
            raise DomainError("product amount bounds must be positive and ordered")
        if not 1 <= self.min_term_months <= self.max_term_months:
            raise DomainError("product term bounds must be positive and ordered")

    @property
    def currency(self) -> str:
        return self.min_amount.currency


@dataclass(frozen=True, slots=True)
class Decision:
    outcome: DecisionOutcome
    actor_id: str
    reason: str
    decided_at: datetime

    def __post_init__(self) -> None:
        if not self.actor_id:
            raise DomainError("decision actor is required")
        reason = self.reason.strip()
        if not reason:
            raise DomainError("decision reason is required")
        object.__setattr__(self, "reason", reason)
        object.__setattr__(self, "decided_at", require_utc(self.decided_at, "decided_at"))


class LoanApplication(AggregateRoot):
    def __init__(
        self,
        *,
        id: UUID,
        borrower_id: str,
        product_id: str,
        product_version: int,
        amount: Money,
        term_months: int,
        submitted_at: datetime,
        status: ApplicationStatus,
        decision: Decision | None,
        version: int = 0,
    ) -> None:
        """Reconstitute an application. Use `submit` to create a new one."""
        super().__init__()
        submitted_at = require_utc(submitted_at, "submitted_at")
        if (status is ApplicationStatus.SUBMITTED) != (decision is None):
            raise DomainError(f"status {status.value} is inconsistent with its decision record")
        if decision is not None and status is not _STATUS_BY_OUTCOME[decision.outcome]:
            raise DomainError(f"status {status.value} contradicts decision {decision.outcome}")
        self._id = id
        self._borrower_id = borrower_id
        self._product_id = product_id
        self._product_version = product_version
        self._amount = amount
        self._term_months = term_months
        self._submitted_at = submitted_at
        self._status = status
        self._decision = decision
        # Optimistic concurrency token, managed by the persistence adapter.
        self.version = version

    @classmethod
    def submit(
        cls,
        *,
        id: UUID,
        borrower_id: str,
        terms: ProductTerms,
        amount: Money,
        term_months: int,
        submitted_at: datetime,
    ) -> LoanApplication:
        if not borrower_id:
            raise InvalidApplication("borrower is required")
        submitted_at = require_utc(submitted_at, "submitted_at")
        _ensure_within_terms(terms, amount, term_months)

        application = cls(
            id=id,
            borrower_id=borrower_id,
            product_id=terms.product_id,
            product_version=terms.version,
            amount=amount,
            term_months=term_months,
            submitted_at=submitted_at,
            status=ApplicationStatus.SUBMITTED,
            decision=None,
        )
        application._record(
            ApplicationSubmitted(
                occurred_at=submitted_at,
                application_id=id,
                borrower_id=borrower_id,
                product_id=terms.product_id,
                product_version=terms.version,
                amount=amount,
                term_months=term_months,
            )
        )
        return application

    def approve(self, *, actor_id: str, reason: str, decided_at: datetime) -> None:
        decision = self._accept_decision(
            Decision(DecisionOutcome.APPROVE, actor_id, reason, decided_at)
        )
        self._record(
            LoanApproved(
                occurred_at=decision.decided_at,
                application_id=self._id,
                borrower_id=self._borrower_id,
                product_id=self._product_id,
                product_version=self._product_version,
                amount=self._amount,
                term_months=self._term_months,
                actor_id=decision.actor_id,
                reason=decision.reason,
            )
        )

    def reject(self, *, actor_id: str, reason: str, decided_at: datetime) -> None:
        decision = self._accept_decision(
            Decision(DecisionOutcome.REJECT, actor_id, reason, decided_at)
        )
        self._record(
            ApplicationRejected(
                occurred_at=decision.decided_at,
                application_id=self._id,
                borrower_id=self._borrower_id,
                actor_id=decision.actor_id,
                reason=decision.reason,
            )
        )

    def _accept_decision(self, decision: Decision) -> Decision:
        if self._status is not ApplicationStatus.SUBMITTED:
            raise StateConflict(f"application {self._id} is already {self._status.value}")
        if decision.actor_id == self._borrower_id:
            raise SelfDecisionNotAllowed("an applicant cannot decide their own application")
        if decision.decided_at < self._submitted_at:
            raise InvalidApplication("a decision cannot predate the submission")
        self._decision = decision
        self._status = _STATUS_BY_OUTCOME[decision.outcome]
        return decision

    @property
    def id(self) -> UUID:
        return self._id

    @property
    def borrower_id(self) -> str:
        return self._borrower_id

    @property
    def product_id(self) -> str:
        return self._product_id

    @property
    def product_version(self) -> int:
        return self._product_version

    @property
    def amount(self) -> Money:
        return self._amount

    @property
    def term_months(self) -> int:
        return self._term_months

    @property
    def submitted_at(self) -> datetime:
        return self._submitted_at

    @property
    def status(self) -> ApplicationStatus:
        return self._status

    @property
    def decision(self) -> Decision | None:
        return self._decision


def _ensure_within_terms(terms: ProductTerms, amount: Money, term_months: int) -> None:
    if not terms.open_for_applications:
        raise InvalidApplication(
            f"product {terms.product_id} v{terms.version} is not open for applications"
        )
    if amount.currency != terms.currency:
        raise InvalidApplication(f"currency must be {terms.currency}, got {amount.currency}")
    if not terms.min_amount <= amount <= terms.max_amount:
        raise InvalidApplication(
            f"amount must be between {terms.min_amount} and {terms.max_amount}"
        )
    if not terms.min_term_months <= term_months <= terms.max_term_months:
        raise InvalidApplication(
            f"term must be between {terms.min_term_months} and {terms.max_term_months} months"
        )
