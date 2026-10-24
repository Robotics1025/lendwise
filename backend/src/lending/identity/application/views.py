"""Read models for the identity API (contract types `Me` and `Session`)."""

from __future__ import annotations

from dataclasses import dataclass

from lending.identity.domain.account import Account
from lending.identity.domain.verification import IdentityStatus
from lending.shared.application.security import Actor


@dataclass(frozen=True, slots=True)
class MeView:
    id: str
    roles: tuple[str, ...]
    email: str | None
    email_verified: bool
    display_name: str | None
    mobile_money_number: str | None
    onboarding_completed: bool
    identity_status: str

    @classmethod
    def of_account(cls, account: Account, identity_status: IdentityStatus) -> MeView:
        return cls(
            id=str(account.id),
            roles=tuple(sorted(account.roles)),
            email=account.email,
            email_verified=account.email_verified,
            display_name=account.display_name,
            mobile_money_number=account.mobile_money_number,
            onboarding_completed=account.onboarding_completed,
            identity_status=identity_status.value,
        )

    @classmethod
    def of_actor(cls, actor: Actor) -> MeView:
        """A caller without an account (development staff headers)."""
        return cls(
            id=actor.id,
            roles=tuple(sorted(role.value for role in actor.roles)),
            email=actor.email,
            email_verified=actor.email_verified,
            display_name=actor.display_name,
            mobile_money_number=None,
            onboarding_completed=False,
            identity_status=IdentityStatus.NOT_STARTED.value,
        )


@dataclass(frozen=True, slots=True)
class SessionView:
    token: str
    expires_at: str
    me: MeView
