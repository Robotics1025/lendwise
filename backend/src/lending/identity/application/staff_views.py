"""Read models for staff administration (contract type `StaffMember` and `Page<StaffMember>`)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from lending.identity.domain.account import Account
from lending.shared.application.serialization import from_primitive, to_primitive


@dataclass(frozen=True, slots=True)
class StaffMemberView:
    id: str
    email: str
    full_name: str
    roles: tuple[str, ...]
    active: bool
    invited_at: str
    activated_at: str | None
    last_sign_in_at: str | None

    @classmethod
    def of(cls, account: Account) -> StaffMemberView:
        return cls(
            id=str(account.id),
            email=account.email_address,
            full_name=account.display_name or "",
            roles=tuple(sorted(account.roles)),
            active=account.active,
            invited_at=(account.invited_at or account.created_at).isoformat(),
            activated_at=None if account.activated_at is None else account.activated_at.isoformat(),
            last_sign_in_at=(
                None if account.last_sign_in_at is None else account.last_sign_in_at.isoformat()
            ),
        )

    def to_dict(self) -> dict[str, Any]:
        return dict(to_primitive(self))

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), sort_keys=True)

    @classmethod
    def from_json(cls, raw: str) -> StaffMemberView:
        return from_primitive(cls, json.loads(raw))


@dataclass(frozen=True, slots=True)
class StaffPage:
    items: tuple[StaffMemberView, ...]
    next_cursor: str | None

    def to_dict(self) -> dict[str, Any]:
        return dict(to_primitive(self))


@dataclass(frozen=True, slots=True)
class StaffInvite:
    """What the CLI prints: the member and their one-time set-password link."""

    member: StaffMemberView
    link: str
    reissued: bool  # True when the account already existed and only got a fresh link
