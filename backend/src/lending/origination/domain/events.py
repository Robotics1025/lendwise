"""Completed facts published by the origination context.

Events never carry the officer's internal note: it is staff-only and stays on the decision record.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from lending.shared.domain.model import DomainEvent
from lending.shared.domain.money import Money


@dataclass(frozen=True, kw_only=True)
class ApplicationSubmitted(DomainEvent):
    application_id: UUID
    borrower_id: str
    product_id: str
    product_version: int
    amount: Money
    term: int
    term_unit: str


@dataclass(frozen=True, kw_only=True)
class ApplicationAssigned(DomainEvent):
    application_id: UUID
    assignee_id: str
    assigned_by: str
    previous_assignee_id: str | None


@dataclass(frozen=True, kw_only=True)
class LoanApproved(DomainEvent):
    application_id: UUID
    borrower_id: str
    product_id: str
    product_version: int
    amount: Money
    term: int
    term_unit: str
    actor_id: str
    reason_codes: tuple[str, ...]
    offer_total_repayable: Money
    offer_expires_at: datetime


@dataclass(frozen=True, kw_only=True)
class ApplicationRejected(DomainEvent):
    application_id: UUID
    borrower_id: str
    actor_id: str
    reason_codes: tuple[str, ...]


@dataclass(frozen=True, kw_only=True)
class OfferAccepted(DomainEvent):
    application_id: UUID
    borrower_id: str
    total_repayable: Money


@dataclass(frozen=True, kw_only=True)
class OfferExpired(DomainEvent):
    application_id: UUID
    borrower_id: str
    expires_at: datetime
