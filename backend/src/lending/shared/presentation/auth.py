"""Resolve the authenticated caller of an HTTP request into an `Actor`."""

from __future__ import annotations

import re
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

    `allowed_roles` limits which roles may be claimed this way; the dev app allows only staff
    roles, so borrowers must sign in with an account (bearer session).
    """

    ID_HEADER = "X-Dev-Actor-Id"
    ROLES_HEADER = "X-Dev-Actor-Roles"

    def __init__(self, allowed_roles: frozenset[Role] | None = None) -> None:
        self._allowed = allowed_roles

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
                role = Role(name)
            except ValueError:
                raise AuthenticationRequired(f"unknown role {name!r}") from None
            if self._allowed is not None and role not in self._allowed:
                raise AuthenticationRequired(
                    f"role {role.value!r} must sign in with an account, not dev headers"
                )
            roles.add(role)
        return Actor(actor_id, frozenset(roles))

    @classmethod
    def present(cls, request: Request) -> bool:
        return bool(request.headers.get(cls.ID_HEADER, "").strip())


class SessionResolver(Protocol):
    def resolve(self, token: str) -> Actor | None:
        """The signed-in caller for a session token, or None if unknown, expired or revoked."""
        ...


BEARER_TOKEN = re.compile(r"[A-Za-z0-9_-]{16,256}")


def bearer_token(request: Request) -> str | None:
    """The token from `Authorization: Bearer <token>`, or None when the header is absent."""
    header = request.headers.get("Authorization")
    if header is None:
        return None
    scheme, _, token = header.strip().partition(" ")
    token = token.strip()
    if scheme.lower() != "bearer" or not BEARER_TOKEN.fullmatch(token):
        raise AuthenticationRequired("malformed Authorization header")
    return token


class SessionAuthenticator:
    """`Authorization: Bearer <opaque session token>`, resolved by the identity context."""

    def __init__(self, sessions: SessionResolver) -> None:
        self._sessions = sessions

    def authenticate(self, request: Request) -> Actor:
        token = bearer_token(request)
        if token is None:
            raise AuthenticationRequired("missing bearer token")
        actor = self._sessions.resolve(token)
        if actor is None:
            raise AuthenticationRequired("session is invalid or expired")
        return actor


class CompositeAuthenticator:
    """A bearer session when the request carries one; otherwise the fallback (dev headers)."""

    def __init__(self, session: SessionAuthenticator, fallback: Authenticator | None) -> None:
        self._session = session
        self._fallback = fallback

    def authenticate(self, request: Request) -> Actor:
        if request.headers.get("Authorization") is not None or self._fallback is None:
            return self._session.authenticate(request)
        return self._fallback.authenticate(request)


def current_actor(request: Request) -> Actor:
    """FastAPI dependency: the caller, authenticated by the app's configured authenticator."""
    authenticator = cast(Authenticator, request.app.state.authenticator)
    return authenticator.authenticate(request)
