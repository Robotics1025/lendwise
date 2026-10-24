"""Completed facts published by the loan products context."""

from __future__ import annotations

from dataclasses import dataclass

from lending.loan_products.domain.terms import VersionTerms
from lending.shared.domain.model import DomainEvent


@dataclass(frozen=True, kw_only=True)
class ProductVersionDrafted(DomainEvent):
    product_id: str
    version: int
    drafted_by: str
    terms: VersionTerms


@dataclass(frozen=True, kw_only=True)
class ProductDraftRevised(DomainEvent):
    product_id: str
    version: int
    edited_by: str
    terms: VersionTerms


@dataclass(frozen=True, kw_only=True)
class LoanProductPublished(DomainEvent):
    product_id: str
    version: int
    terms: VersionTerms
    drafted_by: str
    approver_id: str
    approval_reference: str
    # The version that was open for applications until this one was published, if any.
    superseded_version: int | None


@dataclass(frozen=True, kw_only=True)
class ProductVersionRetired(DomainEvent):
    product_id: str
    version: int
    actor_id: str
    reason: str
