"""Authenticated caller identity and role checks."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum

from lending.shared.application.errors import PermissionDenied


class Role(StrEnum):
    BORROWER = "borrower"
    LOAN_OFFICER = "loan_officer"
    PRODUCT_MANAGER = "product_manager"


@dataclass(frozen=True, slots=True)
class Actor:
    id: str
    roles: frozenset[Role]

    def has(self, role: Role) -> bool:
        return role in self.roles


def require_role(actor: Actor, role: Role) -> None:
    if not actor.has(role):
        raise PermissionDenied(f"requires role {role.value}")
