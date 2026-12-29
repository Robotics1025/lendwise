"""Ports the identity application service depends on."""

from __future__ import annotations

from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime
from types import TracebackType
from typing import Protocol, Self
from uuid import UUID

from lending.identity.domain.account import Account, Session, VerificationToken
from lending.identity.domain.avatar import Avatar
from lending.identity.domain.payment_methods import PaymentMethod
from lending.identity.domain.registry_review import RegistryAnswer
from lending.identity.domain.verification import (
    IdentityStatus,
    IdentityVerification,
    ImageType,
    ReviewOutcome,
)
from lending.shared.application.ports import IdempotencyStore, Outbox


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


@dataclass(frozen=True, slots=True)
class PhoneIdentity:
    subject: str
    phone_number: str


class PhoneTokenVerifier(Protocol):
    def verify(self, id_token: str) -> PhoneIdentity: ...


class GoogleTokenVerifier(Protocol):
    def verify(self, id_token: str) -> GoogleIdentity:
        """Raise `InvalidGoogleToken` unless the token is genuine, current and for this app."""
        ...


@dataclass(frozen=True, slots=True, order=True)
class StaffPosition:
    """Where a staff page ends: oldest account first, ties broken by account id."""

    created_at: datetime
    account_id: UUID


@dataclass(frozen=True, slots=True, order=True)
class CustomerPosition:
    """Where a customer page ends: newest account first, ties broken by account id."""

    created_at: datetime
    account_id: UUID


class Accounts(Protocol):
    def get(self, account_id: UUID) -> Account | None: ...

    def get_by_email(self, email: str) -> Account | None: ...

    def get_by_google_subject(self, subject: str) -> Account | None: ...

    def get_by_login_phone(self, phone: str) -> Account | None:
        """The account with this number, locked until commit so PIN guesses are counted in turn."""
        ...

    def get_by_invite_code(self, invite_code: str) -> Account | None: ...

    def add(self, account: Account) -> None: ...

    def update(self, account: Account) -> None:
        """Stage a change; commit fails with `Conflict` if the account changed since read."""
        ...

    def record_sign_in(self, account_id: UUID, at: datetime) -> None:
        """Store `last_sign_in_at` without a version bump, so parallel sign-ins never conflict."""
        ...

    def list_referred(self, codes: Collection[str], limit: int) -> list[Account]:
        """Accounts that signed up with one of `codes`, newest first."""
        ...

    def list_staff(self, after: StaffPosition | None, limit: int) -> list[Account]:
        """Accounts holding a staff role, after `after`, oldest first."""
        ...

    def search_borrowers(
        self, query: str | None, before: CustomerPosition | None, limit: int
    ) -> list[Account]:
        """Borrower accounts, newest first, strictly before `before`.

        A `query` matches, case-insensitively, part of the name or email; part of the sign-in or
        mobile money number when it has three or more digits (typed as 07..., 256... or +256...);
        or the end of the National ID number (NIN) when it has four or more characters.
        """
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

    def revoke_all(self, account_id: UUID, at: datetime) -> int:
        """Revoke every active session of the account; returns how many were revoked."""
        ...


class EmailLog(Protocol):
    def count_since(self, email: str, since: datetime) -> int: ...

    def add(self, email: str, at: datetime) -> None: ...


class PaymentMethods(Protocol):
    """Numbers borrowers added to repay from (ADR 0015)."""

    def for_account(self, account_id: UUID) -> list[PaymentMethod]:
        """The account's added numbers, oldest first.

        Locks the account's numbers until commit, so concurrent adds are counted in turn.
        """
        ...

    def add(self, method: PaymentMethod) -> None:
        """Store a new number; `Conflict` if the account already has it."""
        ...

    def remove(self, account_id: UUID, method_id: UUID) -> bool:
        """Delete one of the account's numbers; False if it has no such number."""
        ...


class Avatars(Protocol):
    """The borrower's chosen profile photo metadata (ADR 0021); the image is a stored blob."""

    def get(self, account_id: UUID) -> Avatar | None: ...

    def save(self, avatar: Avatar) -> None:
        """Store a first avatar (version 1) or replace version `avatar.version - 1`.

        Fails with `Conflict` at commit (or sooner) if another write got there first.
        """
        ...

    def remove(self, account_id: UUID) -> Avatar | None:
        """Delete the account's avatar metadata; the removed avatar, or None if it had none."""
        ...


# --- Identity verification ----------------------------------------------------------------


@dataclass(frozen=True, slots=True, order=True)
class ReviewPosition:
    """Where a review-queue page ends: oldest submitted first, ties broken by account id."""

    submitted_at: datetime
    account_id: UUID


class IdentityVerifications(Protocol):
    def get(self, account_id: UUID) -> IdentityVerification | None: ...

    def add(self, verification: IdentityVerification) -> None: ...

    def update(self, verification: IdentityVerification) -> None:
        """Stage a change; commit fails with `Conflict` if it changed since it was read."""
        ...

    def list_submitted(
        self, statuses: Sequence[IdentityStatus], after: ReviewPosition | None, limit: int
    ) -> list[IdentityVerification]:
        """Identities with a submission in one of `statuses`, after `after`, oldest first."""
        ...

    def statuses(self, account_ids: Collection[UUID]) -> dict[UUID, IdentityStatus]:
        """The identity status of each account that has a verification record."""
        ...

    def holder_of(self, nin: str, card_number: str, *, excluding: UUID) -> UUID | None:
        """Another account whose pending or verified identity has this NIN (any case) or card
        number (ADR 0022). The database enforces the same with partial unique indexes."""
        ...


@dataclass(frozen=True, slots=True)
class AuditEntry:
    """Who did what to whose identity; written in the same transaction as the change."""

    occurred_at: datetime
    actor_id: str
    action: str
    account_id: UUID
    detail: Mapping[str, str] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class AuditRecord:
    """A committed audit entry and its position in the log (higher is later)."""

    id: int
    entry: AuditEntry


class AuditLog(Protocol):
    def append(self, entry: AuditEntry) -> None: ...

    def for_account(self, account_id: UUID) -> list[AuditEntry]:
        """Committed entries for one account, oldest first."""
        ...

    def page(self, account_id: UUID | None, before: int | None, limit: int) -> list[AuditRecord]:
        """Committed entries (of one account, or all), newest first, with id below `before`."""
        ...

    def latest_by_action(self, action: str) -> list[AuditRecord]:
        """The newest committed entry with this action for each account, newest first."""
        ...


class DocumentStore(Protocol):
    """Opaque blob storage for ID images. Adapters are composed to encrypt at rest."""

    def put(self, key: str, data: bytes) -> None: ...

    def get(self, key: str) -> bytes | None: ...

    def delete(self, key: str) -> None:
        """Remove a blob; a missing key is not an error."""
        ...


@dataclass(frozen=True, slots=True)
class SanitizedImage:
    """A re-encoded JPEG with every piece of metadata (EXIF, GPS, ICC, comments) removed."""

    jpeg: bytes
    width: int
    height: int


class ImageSanitizer(Protocol):
    def sanitize(self, data: bytes, image_type: ImageType) -> SanitizedImage:
        """Decode `data` as `image_type` only and re-encode it as a clean JPEG.

        Raises `UnsupportedImage` if it does not decode as that format.
        """
        ...

    def square(self, data: bytes, image_type: ImageType) -> SanitizedImage:
        """Like `sanitize`, then centre-cropped to the avatar square (ADR 0021).

        Raises `UnsupportedImage` as `sanitize` does and `ImageTooSmall` below the minimum.
        """
        ...


@dataclass(frozen=True, slots=True)
class SubmittedIdentity:
    account_id: UUID
    full_name: str | None
    nin: str
    card_number: str
    date_of_birth: date
    login_phone: str | None = None  # +256…, the SMS-proven sign-in number


@dataclass(frozen=True, slots=True)
class Assessment:
    outcome: ReviewOutcome
    reason_code: str
    note: str
    verifier: str  # recorded as `decided_by` = "verifier:<name>"


@dataclass(frozen=True, slots=True)
class RegistryQuery:
    """What a borrower submitted, as the national ID registry is asked about it."""

    reference: str  # our id for the check, kept by the provider for reconciliation
    nin: str
    card_number: str
    date_of_birth: date
    full_name: str | None


class RegistryUnavailable(Exception):
    """The registry gave no usable answer (timeout, outage, no credit); staff decide instead."""


class NationalIdRegistry(Protocol):
    """Checks submitted details against the national ID register (NIRA), through a provider."""

    def check(self, query: RegistryQuery) -> RegistryAnswer:
        """The registry's answer; raises `RegistryUnavailable` when there is none."""
        ...


class IdentityVerifier(Protocol):
    """Checks a submitted identity (ADR 0006). Manual review first; Smile ID or NIRA later."""

    def assess(self, identity: SubmittedIdentity) -> Assessment | None:
        """A decision, or None to leave the identity pending for an officer to review."""
        ...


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

    @property
    def verifications(self) -> IdentityVerifications: ...

    @property
    def audit(self) -> AuditLog: ...

    @property
    def payment_methods(self) -> PaymentMethods: ...

    @property
    def avatars(self) -> Avatars: ...

    @property
    def idempotency(self) -> IdempotencyStore: ...

    @property
    def outbox(self) -> Outbox:
        """Events committed with the change that caused them (ADR 0003, ADR 0012)."""
        ...

    def __enter__(self) -> Self: ...

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None: ...

    def commit(self) -> None: ...
