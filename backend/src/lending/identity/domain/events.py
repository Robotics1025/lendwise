"""Completed facts published by the identity context (ADR 0012).

Events never carry the reviewer's internal note; a rejection carries only the borrower-facing
text of its reason code.
"""

from __future__ import annotations

from dataclasses import dataclass

from lending.shared.domain.model import DomainEvent


@dataclass(frozen=True, kw_only=True)
class IdentitySubmitted(DomainEvent):
    """The borrower sent their ID for checking (the end of onboarding)."""

    account_id: str


@dataclass(frozen=True, kw_only=True)
class IdentityVerified(DomainEvent):
    account_id: str
    reason_code: str
    decided_by: str


@dataclass(frozen=True, kw_only=True)
class IdentityRejected(DomainEvent):
    account_id: str
    reason_code: str
    reason_text: str
    decided_by: str


@dataclass(frozen=True, kw_only=True)
class ReferralJoined(DomainEvent):
    """Someone signed up with a borrower's invite code (their phone number)."""

    referrer_id: str
    friend_id: str
