"""Completed facts published by the credit context."""

from __future__ import annotations

from dataclasses import dataclass

from lending.shared.domain.model import DomainEvent
from lending.shared.domain.money import Money

# Outbox entries of the credit context name their aggregate: the policy, or a borrower.
POLICY_AGGREGATE_ID = "limit-policy"


@dataclass(frozen=True, kw_only=True)
class LimitPolicyDrafted(DomainEvent):
    version: int
    author_id: str


@dataclass(frozen=True, kw_only=True)
class LimitPolicyRevised(DomainEvent):
    version: int
    editor_id: str


@dataclass(frozen=True, kw_only=True)
class LimitPolicyPublished(DomainEvent):
    version: int
    author_id: str
    approver_id: str
    retired_version: int | None


@dataclass(frozen=True, kw_only=True)
class BorrowingLimitChanged(DomainEvent):
    """Every change to a borrower's limit or status; the audit trail of the ladder."""

    borrower_id: str
    cause: str
    from_limit: Money
    to_limit: Money
    frozen: bool
    actor_id: str | None
    reason: str | None
