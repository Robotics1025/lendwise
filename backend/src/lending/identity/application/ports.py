"""Ports the identity application service depends on."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from types import TracebackType
from typing import Protocol, Self
from uuid import UUID

from lending.identity.domain.account import Account, Session, VerificationToken


class PasswordHasher(Protocol):
    def hash(self, password: str) -> str: ...

    def verify(self, password_hash: str, password: str) -> bool: ...

    def needs_rehash(self, password_hash: str) -> bool: ...


class EmailSender(Protocol):
    def send(self, *, to: str, subject: str, body: str) -> None: ...


@dataclass(frozen=True, slots=True)
class GoogleIdentity:
    """Claims of a verified Firebase ID token for a Google sign-in."""

    subject: str
    email: str
    email_verified: bool
    name: str | None


class GoogleTokenVerifier(Protocol):
    def verify(self, id_token: str) -> GoogleIdentity:
        """Raise `InvalidGoogleToken` unless the token is genuine, current and for this app."""
        ...


class Accounts(Protocol):
    def get(self, account_id: UUID) -> Account | None: ...

    def get_by_email(self, email: str) -> Account | None: ...

    def get_by_google_subject(self, subject: str) -> Account | None: ...

    def add(self, account: Account) -> None: ...

    def update(self, account: Account) -> None:
        """Stage a change; commit fails with `Conflict` if the account changed since read."""
        ...


class VerificationTokens(Protocol):
    def add(self, token: VerificationToken) -> None: ...

    def get(self, token_hash: str) -> VerificationToken | None: ...

    def mark_used(self, token_hash: str, at: datetime) -> bool:
        """Atomically use an unused token. False if it was already used (by a concurrent call)."""
        ...

    def revoke_unused(self, account_id: UUID, at: datetime) -> None:
        """Mark every unused token of the account as used (a newer one replaces them)."""
        ...


class Sessions(Protocol):
    def add(self, session: Session) -> None: ...

    def get(self, token_hash: str) -> Session | None: ...

    def update(self, session: Session) -> None:
        """Store expiry/last-seen; a revocation once stored is never undone."""
        ...


class EmailLog(Protocol):
    def count_since(self, email: str, since: datetime) -> int: ...

    def add(self, email: str, at: datetime) -> None: ...


class UnitOfWork(Protocol):
    """Everything in one unit of work commits together or not at all."""

    @property
    def accounts(self) -> Accounts: ...

    @property
    def tokens(self) -> VerificationTokens: ...

    @property
    def sessions(self) -> Sessions: ...

    @property
    def email_log(self) -> EmailLog: ...

    def __enter__(self) -> Self: ...

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None: ...

    def commit(self) -> None: ...
