"""Accounts, email verification and staff invite tokens, sessions and consents.

Borrower accounts (Task B8) and staff accounts (docs/api/mvp-contract.md "Staff accounts") share
this model. An account is either a borrower (exactly the `borrower` role) or staff (one or more
staff roles), never both.

Secrets never live here in clear: passwords are stored as a hash computed by an infrastructure
adapter, and verification, invite and session tokens only as their SHA-256 digest.
"""

from __future__ import annotations

import hashlib
import re
from collections.abc import Iterable
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta
from enum import StrEnum
from uuid import UUID

from lending.shared.domain.model import DomainError, require_utc

PASSWORD_LENGTH = (10, 128)
EMAIL_MAX_LENGTH = 254
# Deliberately simple: one @, a dot in the domain, no spaces. Delivery proves the rest.
_EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
UGANDA_MSISDN = re.compile(r"2567[0-9]{8}")
FULL_NAME_LENGTH = (2, 100)
VERIFICATION_TTL = timedelta(hours=24)
INVITE_TTL = timedelta(hours=72)
SESSION_TTL = timedelta(days=30)
# Staff sessions are absolute: they never slide past 12 hours from sign-in.
STAFF_SESSION_TTL = timedelta(hours=12)
BORROWER_ROLE = "borrower"
# Mirrors `StaffRole` in packages/api-types (every `Role` except `borrower`).
STAFF_ROLES = frozenset(
    {
        "loan_officer",
        "credit_manager",
        "product_manager",
        "product_approver",
        "operations",
        "auditor",
        "admin",
    }
)
ADMIN_ROLE = "admin"
REQUIRED_CONSENTS = ("privacy_notice", "credit_reference_check")
CONSENT_KINDS = (*REQUIRED_CONSENTS, "marketing")


class InvalidAccount(DomainError):
    pass


def normalise_email(raw: str) -> str:
    email = raw.strip().lower() if isinstance(raw, str) else ""
    if len(email) > EMAIL_MAX_LENGTH or not _EMAIL.fullmatch(email):
        raise InvalidAccount("email must be a valid email address")
    return email


def check_password_policy(password: str) -> None:
    low, high = PASSWORD_LENGTH
    if not isinstance(password, str) or not low <= len(password) <= high:
        raise InvalidAccount(f"password must be {low} to {high} characters")


def check_staff_roles(roles: Iterable[str]) -> frozenset[str]:
    """One or more staff roles, and nothing else (never `borrower`)."""
    wanted = frozenset(roles)
    if not wanted:
        raise InvalidAccount("staff need at least one role")
    unknown = sorted(wanted - STAFF_ROLES)
    if unknown:
        raise InvalidAccount(f"not staff roles: {unknown}")
    return wanted


def check_full_name(raw: str) -> str:
    name = " ".join(raw.split()) if isinstance(raw, str) else ""
    if not FULL_NAME_LENGTH[0] <= len(name) <= FULL_NAME_LENGTH[1]:
        raise InvalidAccount("full_name must be 2 to 100 characters")
    return name


def digest(secret: str) -> str:
    """SHA-256 of a high-entropy random token. Only the digest is ever stored."""
    return hashlib.sha256(secret.encode()).hexdigest()


@dataclass(frozen=True, slots=True)
class Consent:
    kind: str
    granted: bool
    recorded_at: datetime
    notice_version: str

    def __post_init__(self) -> None:
        if self.kind not in CONSENT_KINDS:
            raise InvalidAccount(f"unknown consent {self.kind!r}")
        object.__setattr__(self, "recorded_at", require_utc(self.recorded_at, "recorded_at"))


@dataclass(frozen=True, slots=True)
class Onboarding:
    full_name: str
    mobile_money_number: str
    consents: tuple[Consent, ...]
    completed_at: datetime

    def __post_init__(self) -> None:
        object.__setattr__(self, "full_name", check_full_name(self.full_name))
        if not isinstance(self.mobile_money_number, str) or not UGANDA_MSISDN.fullmatch(
            self.mobile_money_number
        ):
            raise InvalidAccount("mobile_money_number must be a Uganda number like 2567XXXXXXXX")
        by_kind = {c.kind: c for c in self.consents}
        for kind in REQUIRED_CONSENTS:
            if kind not in by_kind or not by_kind[kind].granted:
                raise InvalidAccount(f"consent {kind} is required")
        object.__setattr__(self, "completed_at", require_utc(self.completed_at, "completed_at"))

    def consent(self, kind: str) -> Consent | None:
        return next((c for c in self.consents if c.kind == kind), None)


@dataclass(slots=True)
class Account:
    """A person who can sign in: a borrower (role `borrower`) or staff (staff roles only)."""

    id: UUID
    email: str
    email_verified: bool
    roles: frozenset[str]
    created_at: datetime
    password_hash: str | None = None
    google_subject: str | None = None
    display_name: str | None = None
    onboarding: Onboarding | None = None
    version: int = 0
    active: bool = True
    invited_at: datetime | None = None  # staff: when the invite was issued
    activated_at: datetime | None = None  # staff: when the password was first set
    last_sign_in_at: datetime | None = None

    def __post_init__(self) -> None:
        self.email = normalise_email(self.email)
        self.created_at = require_utc(self.created_at, "created_at")
        self.roles = frozenset(self.roles)
        if BORROWER_ROLE in self.roles and len(self.roles) > 1:
            raise InvalidAccount("an account is a borrower or staff, never both")
        for name in ("invited_at", "activated_at", "last_sign_in_at"):
            value = getattr(self, name)
            if value is not None:
                setattr(self, name, require_utc(value, name))

    @classmethod
    def invite_staff(
        cls, *, id: UUID, email: str, full_name: str, roles: frozenset[str], at: datetime
    ) -> Account:
        """An unverified staff account without a password, until the invite is accepted."""
        at = require_utc(at, "at")
        return cls(
            id=id,
            email=email,
            email_verified=False,
            roles=check_staff_roles(roles),
            created_at=at,
            display_name=check_full_name(full_name),
            invited_at=at,
        )

    @property
    def is_staff(self) -> bool:
        return bool(self.roles & STAFF_ROLES)

    @property
    def is_admin(self) -> bool:
        return ADMIN_ROLE in self.roles

    @property
    def session_ttl(self) -> timedelta:
        return STAFF_SESSION_TTL if self.is_staff else SESSION_TTL

    def change_staff_roles(self, roles: frozenset[str]) -> None:
        if not self.is_staff:
            raise InvalidAccount("only staff accounts have staff roles")
        self.roles = check_staff_roles(roles)

    def deactivate(self) -> None:
        self.active = False

    def reactivate(self) -> None:
        self.active = True

    def set_password(self, password_hash: str, at: datetime) -> None:
        """Accept a staff invite (or a reset link): proves the email and sets the password."""
        at = require_utc(at, "at")
        self.password_hash = password_hash
        self.email_verified = True
        if self.activated_at is None:
            self.activated_at = at

    @property
    def onboarding_completed(self) -> bool:
        return self.onboarding is not None

    @property
    def mobile_money_number(self) -> str | None:
        return None if self.onboarding is None else self.onboarding.mobile_money_number

    def verify_email(self) -> None:
        self.email_verified = True

    def link_google(self, subject: str, *, display_name: str | None) -> None:
        """Attach a Google identity that proved ownership of this account's email.

        If the email was never verified, whoever set the password never proved they own the
        address (they may have registered it first to hijack it later), so the password is
        dropped and the owner signs in with Google.
        """
        if not subject:
            raise InvalidAccount("google subject is required")
        if self.google_subject is not None and self.google_subject != subject:
            raise InvalidAccount("this email is linked to a different Google account")
        if not self.email_verified:
            self.password_hash = None
            self.email_verified = True
        self.google_subject = subject
        if self.display_name is None and display_name:
            self.display_name = display_name.strip()[:100] or None

    def complete_onboarding(
        self,
        *,
        full_name: str,
        mobile_money_number: str,
        consents: dict[str, bool],
        notice_versions: dict[str, str],
        at: datetime,
    ) -> None:
        """Record the profile and consents. Re-submitting keeps first grant timestamps."""
        at = require_utc(at, "at")
        previous = self.onboarding
        recorded: list[Consent] = []
        for kind in CONSENT_KINDS:
            granted = consents.get(kind)
            if not isinstance(granted, bool):
                raise InvalidAccount(f"consent {kind} must be true or false")
            earlier = None if previous is None else previous.consent(kind)
            if earlier is not None and earlier.granted == granted:
                recorded.append(earlier)
            else:
                recorded.append(Consent(kind, granted, at, notice_versions[kind]))
        self.onboarding = Onboarding(
            full_name=full_name,
            mobile_money_number=mobile_money_number,
            consents=tuple(recorded),
            completed_at=at if previous is None else previous.completed_at,
        )
        self.display_name = self.onboarding.full_name


class TokenPurpose(StrEnum):
    """What a single-use emailed token may be redeemed for; one can never stand in for another."""

    VERIFY_EMAIL = "verify_email"
    SET_PASSWORD = "set_password"


_TOKEN_TTL = {TokenPurpose.VERIFY_EMAIL: VERIFICATION_TTL, TokenPurpose.SET_PASSWORD: INVITE_TTL}


@dataclass(frozen=True, slots=True)
class VerificationToken:
    token_hash: str
    account_id: UUID
    created_at: datetime
    expires_at: datetime
    used_at: datetime | None = None
    purpose: TokenPurpose = TokenPurpose.VERIFY_EMAIL

    @classmethod
    def issue(
        cls,
        token_hash: str,
        account_id: UUID,
        at: datetime,
        purpose: TokenPurpose = TokenPurpose.VERIFY_EMAIL,
    ) -> VerificationToken:
        at = require_utc(at, "at")
        return cls(token_hash, account_id, at, at + _TOKEN_TTL[purpose], purpose=purpose)

    def usable(self, at: datetime, purpose: TokenPurpose = TokenPurpose.VERIFY_EMAIL) -> bool:
        return self.purpose is purpose and self.used_at is None and at < self.expires_at


@dataclass(slots=True)
class Session:
    token_hash: str
    account_id: UUID
    created_at: datetime
    expires_at: datetime
    revoked_at: datetime | None = None
    last_seen_at: datetime | None = field(default=None)

    @classmethod
    def start(
        cls, token_hash: str, account_id: UUID, at: datetime, ttl: timedelta = SESSION_TTL
    ) -> Session:
        at = require_utc(at, "at")
        return cls(token_hash, account_id, at, at + ttl, last_seen_at=at)

    def active(self, at: datetime) -> bool:
        return self.revoked_at is None and at < self.expires_at

    def slide(self, at: datetime) -> bool:
        """Extend a 30-day sliding expiry. Returns whether anything changed worth storing."""
        target = at + SESSION_TTL
        if target - self.expires_at < timedelta(minutes=5):
            return False
        self.expires_at = target
        self.last_seen_at = at
        return True

    def revoke(self, at: datetime) -> None:
        if self.revoked_at is None:
            self.revoked_at = at


def with_used(token: VerificationToken, at: datetime) -> VerificationToken:
    return replace(token, used_at=at)
