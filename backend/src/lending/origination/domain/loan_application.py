"""LoanApplication aggregate. See ADR 0005, work item ORIG-001 and plan Task B4.

Lifecycle:

    submitted -> in_review (assigned) -> approved (offer issued) -> offer_accepted
                                                                 -> offer_expired
    submitted | in_review -> rejected

Applications stored before migration 0002 may lack a profile, reason codes or an offer; the
reconstitution constructor accepts that history, while every command enforces today's rules.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime
from enum import StrEnum
from uuid import UUID

from lending.origination.domain.applicant import ApplicantProfile
from lending.origination.domain.events import (
    ApplicationAssigned,
    ApplicationRejected,
    ApplicationSubmitted,
    LoanApproved,
    OfferAccepted,
    OfferExpired,
)
from lending.origination.domain.offer import Acceptance, Offer
from lending.origination.domain.product_terms import (
    TERM_UNITS,
    ensure_within_terms,
)
from lending.origination.domain.product_terms import (
    InvalidApplication as InvalidApplication,
)
from lending.origination.domain.product_terms import (
    ProductTerms as ProductTerms,
)
from lending.origination.domain.product_terms import (
    QuoteFee as QuoteFee,
)
from lending.origination.domain.quote import Quote
from lending.origination.domain.reason_codes import check_code_count
from lending.shared.domain.calendar import kampala_date
from lending.shared.domain.model import AggregateRoot, DomainError, StateConflict, require_utc
from lending.shared.domain.money import Money

NOTE_MAX_LENGTH = 1000


class SelfDecisionNotAllowed(DomainError):
    pass


class ApplicationStatus(StrEnum):
    SUBMITTED = "submitted"
    IN_REVIEW = "in_review"
    APPROVED = "approved"
    OFFER_ACCEPTED = "offer_accepted"
    REJECTED = "rejected"
    OFFER_EXPIRED = "offer_expired"


OPEN_STATUSES = frozenset({ApplicationStatus.SUBMITTED, ApplicationStatus.IN_REVIEW})


class DecisionOutcome(StrEnum):
    APPROVE = "approve"
    REJECT = "reject"


_STATUSES_BY_OUTCOME = {
    DecisionOutcome.APPROVE: frozenset(
        {
            ApplicationStatus.APPROVED,
            ApplicationStatus.OFFER_ACCEPTED,
            ApplicationStatus.OFFER_EXPIRED,
        }
    ),
    DecisionOutcome.REJECT: frozenset({ApplicationStatus.REJECTED}),
}


@dataclass(frozen=True, slots=True)
class Decision:
    """A recorded human decision. `note` is internal to staff and never shown to borrowers."""

    outcome: DecisionOutcome
    actor_id: str
    reason_codes: tuple[str, ...]
    note: str
    decided_at: datetime

    def __post_init__(self) -> None:
        if not self.actor_id:
            raise DomainError("decision actor is required")
        if not isinstance(self.note, str) or len(self.note) > NOTE_MAX_LENGTH:
            raise InvalidApplication(f"decision note must be at most {NOTE_MAX_LENGTH} characters")
        object.__setattr__(self, "note", self.note.strip())
        object.__setattr__(self, "reason_codes", tuple(self.reason_codes))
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
        term: int,
        term_unit: str,
        submitted_at: datetime,
        sla_due_at: datetime,
        status: ApplicationStatus,
        decision: Decision | None,
        applicant: ApplicantProfile | None = None,
        assignee_id: str | None = None,
        offer: Offer | None = None,
        acceptance: Acceptance | None = None,
        version: int = 0,
    ) -> None:
        """Reconstitute an application. Use `submit` to create a new one."""
        super().__init__()
        submitted_at = require_utc(submitted_at, "submitted_at")
        sla_due_at = require_utc(sla_due_at, "sla_due_at")
        status = ApplicationStatus(status)
        if (status in OPEN_STATUSES) != (decision is None):
            raise DomainError(f"status {status.value} is inconsistent with its decision record")
        if decision is not None and status not in _STATUSES_BY_OUTCOME[decision.outcome]:
            raise DomainError(f"status {status.value} contradicts decision {decision.outcome}")
        if status is ApplicationStatus.IN_REVIEW and not assignee_id:
            raise DomainError("an application in review needs an assignee")
        if offer is not None and (decision is None or decision.outcome is DecisionOutcome.REJECT):
            raise DomainError("only an approved application carries an offer")
        if (
            status in (ApplicationStatus.OFFER_ACCEPTED, ApplicationStatus.OFFER_EXPIRED)
            and offer is None
        ):
            raise DomainError(f"status {status.value} needs an offer")
        if (status is ApplicationStatus.OFFER_ACCEPTED) != (acceptance is not None):
            raise DomainError(f"status {status.value} is inconsistent with its acceptance record")
        if term_unit not in TERM_UNITS or term < 1:
            raise DomainError(f"term {term} {term_unit} is not a valid loan term")
        self._id = id
        self._borrower_id = borrower_id
        self._product_id = product_id
        self._product_version = product_version
        self._amount = amount
        self._term = term
        self._term_unit = term_unit
        self._submitted_at = submitted_at
        self._sla_due_at = sla_due_at
        self._status = status
        self._decision = decision
        self._applicant = applicant
        self._assignee_id = assignee_id
        self._offer = offer
        self._acceptance = acceptance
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
        term: int,
        term_unit: str,
        submitted_at: datetime,
        applicant: ApplicantProfile,
        sla_due_at: datetime,
        submitted_on: date | None = None,
    ) -> LoanApplication:
        """`submitted_on` is the local calendar date of `submitted_at` (Kampala by default)."""
        if not borrower_id:
            raise InvalidApplication("borrower is required")
        if not isinstance(applicant, ApplicantProfile):
            raise InvalidApplication("applicant profile is required")
        submitted_at = require_utc(submitted_at, "submitted_at")
        sla_due_at = require_utc(sla_due_at, "sla_due_at")
        if sla_due_at < submitted_at:
            raise InvalidApplication("the review deadline cannot predate the submission")
        ensure_within_terms(terms, amount, term, term_unit)
        applicant.check_age(submitted_on or kampala_date(submitted_at))

        application = cls(
            id=id,
            borrower_id=borrower_id,
            product_id=terms.product_id,
            product_version=terms.version,
            amount=amount,
            term=term,
            term_unit=term_unit,
            submitted_at=submitted_at,
            sla_due_at=sla_due_at,
            status=ApplicationStatus.SUBMITTED,
            decision=None,
            applicant=applicant,
        )
        application._record(
            ApplicationSubmitted(
                occurred_at=submitted_at,
                application_id=id,
                borrower_id=borrower_id,
                product_id=terms.product_id,
                product_version=terms.version,
                amount=amount,
                term=term,
                term_unit=term_unit,
            )
        )
        return application

    # --- Commands ------------------------------------------------------------------------

    def assign(self, assignee_id: str, *, at: datetime, assigned_by: str) -> None:
        """Start (or hand over) the review. Review time counts from the first assignment."""
        at = require_utc(at, "assigned_at")
        if self._status not in OPEN_STATUSES:
            raise StateConflict(f"application {self._id} is already {self._status.value}")
        if not assignee_id or not assignee_id.strip() or not assigned_by:
            raise InvalidApplication("assignee and assigning actor are required")
        if assignee_id == self._borrower_id:
            raise SelfDecisionNotAllowed("an applicant cannot review their own application")
        if at < self._submitted_at:
            raise InvalidApplication("an assignment cannot predate the submission")
        previous = self._assignee_id
        self._assignee_id = assignee_id
        self._status = ApplicationStatus.IN_REVIEW
        self._record(
            ApplicationAssigned(
                occurred_at=at,
                application_id=self._id,
                assignee_id=assignee_id,
                assigned_by=assigned_by,
                previous_assignee_id=previous,
            )
        )

    def approve(
        self,
        *,
        actor_id: str,
        reason_codes: Sequence[str],
        note: str,
        decided_at: datetime,
        offer_quote: Quote,
        offer_expires_at: datetime,
    ) -> None:
        """Approve and issue a binding offer priced by `offer_quote`."""
        decision = Decision(
            DecisionOutcome.APPROVE, actor_id, check_code_count(reason_codes), note, decided_at
        )
        self._check_decidable(decision)
        if (
            offer_quote.product_id != self._product_id
            or offer_quote.product_version != self._product_version
            or offer_quote.principal != self._amount
            or offer_quote.term != self._term
            or offer_quote.term_unit != self._term_unit
        ):
            raise InvalidApplication("the offer must price this application's product and terms")
        offer = Offer(quote=offer_quote, issued_at=decision.decided_at, expires_at=offer_expires_at)
        self._decision = decision
        self._offer = offer
        self._status = ApplicationStatus.APPROVED
        self._record(
            LoanApproved(
                occurred_at=decision.decided_at,
                application_id=self._id,
                borrower_id=self._borrower_id,
                product_id=self._product_id,
                product_version=self._product_version,
                amount=self._amount,
                term=self._term,
                term_unit=self._term_unit,
                actor_id=decision.actor_id,
                reason_codes=decision.reason_codes,
                offer_total_repayable=offer.quote.total_repayable,
                offer_expires_at=offer.expires_at,
            )
        )

    def reject(
        self, *, actor_id: str, reason_codes: Sequence[str], note: str, decided_at: datetime
    ) -> None:
        decision = Decision(
            DecisionOutcome.REJECT, actor_id, check_code_count(reason_codes), note, decided_at
        )
        self._check_decidable(decision)
        self._decision = decision
        self._status = ApplicationStatus.REJECTED
        self._record(
            ApplicationRejected(
                occurred_at=decision.decided_at,
                application_id=self._id,
                borrower_id=self._borrower_id,
                actor_id=decision.actor_id,
                reason_codes=decision.reason_codes,
            )
        )

    def accept_offer(
        self, *, borrower_id: str, total_repayable: Money, confirmation_text: str, at: datetime
    ) -> None:
        """The borrower accepts the exact offer they were shown, before it expires."""
        at = require_utc(at, "accepted_at")
        if borrower_id != self._borrower_id:
            raise InvalidApplication("only the applicant can accept this offer")
        offer = self._offer
        if self._status is not ApplicationStatus.APPROVED or offer is None:
            raise StateConflict(f"application {self._id} has no open offer ({self._status.value})")
        if offer.is_expired(at):
            raise StateConflict(f"the offer expired at {offer.expires_at.isoformat()}")
        if total_repayable != offer.quote.total_repayable:
            raise StateConflict("the total to repay does not match the current offer")
        if confirmation_text != offer.confirmation_text_required:
            raise InvalidApplication("the confirmation text does not match the offer")
        self._acceptance = Acceptance(
            accepted_at=at, total_repayable=total_repayable, confirmation_text=confirmation_text
        )
        self._status = ApplicationStatus.OFFER_ACCEPTED
        self._record(
            OfferAccepted(
                occurred_at=at,
                application_id=self._id,
                borrower_id=self._borrower_id,
                total_repayable=total_repayable,
            )
        )

    def expire_offer(self, at: datetime) -> None:
        at = require_utc(at, "expired_at")
        offer = self._offer
        if self._status is not ApplicationStatus.APPROVED or offer is None:
            raise StateConflict(f"application {self._id} has no open offer ({self._status.value})")
        if not offer.is_expired(at):
            raise StateConflict(f"the offer is valid until {offer.expires_at.isoformat()}")
        self._status = ApplicationStatus.OFFER_EXPIRED
        self._record(
            OfferExpired(
                occurred_at=at,
                application_id=self._id,
                borrower_id=self._borrower_id,
                expires_at=offer.expires_at,
            )
        )

    def _check_decidable(self, decision: Decision) -> None:
        if self._status not in OPEN_STATUSES:
            raise StateConflict(f"application {self._id} is already {self._status.value}")
        if decision.actor_id == self._borrower_id:
            raise SelfDecisionNotAllowed("an applicant cannot decide their own application")
        if decision.decided_at < self._submitted_at:
            raise InvalidApplication("a decision cannot predate the submission")

    # --- Queries -------------------------------------------------------------------------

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
    def term(self) -> int:
        return self._term

    @property
    def term_unit(self) -> str:
        return self._term_unit

    @property
    def submitted_at(self) -> datetime:
        return self._submitted_at

    @property
    def sla_due_at(self) -> datetime:
        return self._sla_due_at

    @property
    def status(self) -> ApplicationStatus:
        return self._status

    @property
    def decision(self) -> Decision | None:
        return self._decision

    @property
    def applicant(self) -> ApplicantProfile | None:
        return self._applicant

    @property
    def assignee_id(self) -> str | None:
        return self._assignee_id

    @property
    def offer(self) -> Offer | None:
        return self._offer

    @property
    def acceptance(self) -> Acceptance | None:
        return self._acceptance
