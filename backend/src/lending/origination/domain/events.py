"""Completed facts published by the origination context."""

from __future__ import annotations

from dataclasses import dataclass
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
    term_months: int


@dataclass(frozen=True, kw_only=True)
class LoanApproved(DomainEvent):
    application_id: UUID
    borrower_id: str
    product_id: str
    product_version: int
    amount: Money
    term_months: int
    actor_id: str
    reason: str


@dataclass(frozen=True, kw_only=True)
class ApplicationRejected(DomainEvent):
    application_id: UUID
    borrower_id: str
    actor_id: str
    reason: str
