"""Authenticated caller identity and role checks."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum

from lending.shared.application.errors import PermissionDenied


class Role(StrEnum):
    """Mirrors the `Role` union in packages/api-types; adding one is a contract change."""

    BORROWER = "borrower"
    # Runs the console: every staff action (ADR 0035).
    ADMIN = "admin"
    # Looks only: reads everything staff can read, changes nothing.
    AUDITOR = "auditor"


@dataclass(frozen=True, slots=True)
class Actor:
    id: str
    roles: frozenset[Role]
    # Account details, known when the caller signed in with an account (not dev headers).
    email: str | None = None
    email_verified: bool = False
    display_name: str | None = None

    def has(self, role: Role) -> bool:
        return role in self.roles


def require_role(actor: Actor, role: Role) -> None:
    if not actor.has(role):
        raise PermissionDenied(f"requires role {role.value}")
