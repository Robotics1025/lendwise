"""`GET /v1/me`: who the caller is, as the authenticator resolved them."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated

from fastapi import APIRouter, Depends

from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

router = APIRouter(prefix="/v1", tags=["me"])


@dataclass(frozen=True, slots=True)
class MeView:
    """API contract `Me`."""

    id: str
    roles: tuple[str, ...]
    email: str | None
    email_verified: bool
    display_name: str | None

    @classmethod
    def of(cls, actor: Actor) -> MeView:
        return cls(
            id=actor.id,
            roles=tuple(sorted(role.value for role in actor.roles)),
            email=actor.email,
            email_verified=actor.email_verified,
            display_name=actor.display_name,
        )


@router.get("/me", response_model=MeView)
def me(actor: Annotated[Actor, Depends(current_actor)]) -> MeView:
    return MeView.of(actor)
