"""Resolve the authenticated caller of an HTTP request into an `Actor`."""

from __future__ import annotations

from typing import Protocol, cast

from fastapi import Request

from lending.shared.application.security import Actor, Role


class AuthenticationRequired(Exception):
    """The request carries no valid credentials."""


class Authenticator(Protocol):
    def authenticate(self, request: Request) -> Actor:
        """Return the caller or raise `AuthenticationRequired`."""
        ...


class DevHeaderAuthenticator:
    """DEVELOPMENT AND TESTS ONLY. NEVER USE IN PRODUCTION.

    Trusts the caller-supplied `X-Dev-Actor-Id` and `X-Dev-Actor-Roles` headers verbatim, so
    anyone can claim any identity and any role, including `loan_officer`. A real deployment
    must use an authenticator that verifies signed credentials.
    """

    ID_HEADER = "X-Dev-Actor-Id"
    ROLES_HEADER = "X-Dev-Actor-Roles"

    def authenticate(self, request: Request) -> Actor:
        actor_id = request.headers.get(self.ID_HEADER, "").strip()
        if not actor_id:
            raise AuthenticationRequired(f"missing {self.ID_HEADER} header")
        raw_roles = request.headers.get(self.ROLES_HEADER, "")
        roles: set[Role] = set()
        for name in (part.strip() for part in raw_roles.split(",")):
            if not name:
                continue
            try:
                roles.add(Role(name))
            except ValueError:
                raise AuthenticationRequired(f"unknown role {name!r}") from None
        return Actor(actor_id, frozenset(roles))


def current_actor(request: Request) -> Actor:
    """FastAPI dependency: the caller, authenticated by the app's configured authenticator."""
    authenticator = cast(Authenticator, request.app.state.authenticator)
    return authenticator.authenticate(request)
