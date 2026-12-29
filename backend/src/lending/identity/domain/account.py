"""Accounts, email verification and staff invite tokens, sessions and consents.

Borrower accounts (Task B8) and staff accounts (docs/api/mvp-contract.md "Staff accounts") share
this model. An account is either a borrower (exactly the `borrower` role) or staff (one or more
staff roles), never both.

Secrets never live here in clear: passwords are stored as a hash computed by an infrastructure
adapter, and verification, invite and session tokens only as their SHA-256 digest.
"""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from collections.abc import Collection, Iterable, Mapping
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta
from decimal import Decimal
from enum import StrEnum
from typing import cast
from uuid import UUID

from lending.shared.domain.mobile_money import UnsupportedNumber, normalise_mobile_money_number
from lending.shared.domain.model import DomainError, StateConflict, require_utc
from lending.shared.domain.money import Money
from lending.shared.domain.text import InvalidText, clean_person_name, clean_text

PASSWORD_LENGTH = (10, 128)
PASSWORD_MAX_ATTEMPTS = 5
PASSWORD_LOCK = timedelta(minutes=15)
PIN = re.compile(r"[0-9]{4}")
_DIGITS = "0123456789"
PIN_MAX_ATTEMPTS = 5
PIN_LOCK = timedelta(minutes=15)
LOGIN_PHONE = re.compile(r"\+2567[0-9]{8}")
REFERRAL_CODE = re.compile(r"[A-Z0-9-]{3,32}")
INVITE_CODE_PREFIX = "LW-"
INVITE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789"
INVITE_CODE_LENGTH = 6
INVITE_CODE = re.compile(r"LW-[ABCDEFGHJKMNPQRSTVWXYZ23456789]{6}")
EMAIL_MAX_LENGTH = 254
# Deliberately simple: one @, a dot in the domain, no spaces. Delivery proves the rest.
_EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
# As stored (no "+"). New numbers are MTN or Airtel (`normalise_mobile_money_number`); the
# pattern stays as wide as what earlier onboardings stored.
UGANDA_MSISDN = re.compile(r"2567[0-9]{8}|25639[0-9]{7}")
NATIONALITY = "Ugandan"
_NATIONALITY_ALIASES = frozenset({"ugandan", "ug", "uganda"})
FULL_NAME_LENGTH = (2, 100)
VERIFICATION_TTL = timedelta(hours=24)
EMAIL_CODE_TTL = timedelta(minutes=15)
EMAIL_CODE_MAX_ATTEMPTS = 5
EMAIL_CODE_RESEND_AFTER = timedelta(seconds=60)
EMAIL_CODE = re.compile(r"[0-9]{6}")
INVITE_TTL = timedelta(hours=72)
RESET_TOKEN_TTL = timedelta(minutes=15)
SESSION_TTL = timedelta(days=30)
# Staff sessions are absolute: they never slide past 12 hours from sign-in.
STAFF_SESSION_TTL = timedelta(hours=12)
BORROWER_ROLE = "borrower"
# Mirrors `StaffRole` in packages/api-types (every `Role` except `borrower`).
STAFF_ROLES = frozenset({"admin", "auditor"})
ADMIN_ROLE = "admin"
# Consents an onboarding recorded before the borrower profile existed (no `profile`) required.
LEGACY_REQUIRED_CONSENTS = ("privacy_notice", "credit_reference_check")
REQUIRED_CONSENTS = (*LEGACY_REQUIRED_CONSENTS, "accurate_information", "identity_verification")
CONSENT_KINDS = (*REQUIRED_CONSENTS, "marketing")
PROFILE_CURRENCY = "UGX"
MAX_MONTHLY_INCOME = Decimal(1_000_000_000)
_WHOLE_SHILLINGS = re.compile(r"[0-9]{1,10}")


class InvalidAccount(DomainError):
    pass


class ProfileLocked(StateConflict):
    """Name or payout number changed while the identity is pending review or verified."""


class PayoutNumberMismatch(DomainError):
    """A phone sign-in account named a payout number other than the one it signs in with."""


def _clean(raw: object, name: str, low: int, high: int, *, field: str | None = None) -> str:
    """Typed text cleaned by the shared rule (ADR 0022), as an `InvalidAccount`."""
    try:
        return clean_text(raw, field=name, low=low, high=high)  # type: ignore[arg-type]
    except InvalidText as error:
        raise InvalidAccount(str(error), field=field or name) from None


def _clean_name(raw: object, name: str, *, field: str | None = None) -> str:
    try:
        return clean_person_name(raw, field=name)  # type: ignore[arg-type]
    except InvalidText as error:
        raise InvalidAccount(str(error), field=field or name) from None


def normalise_email(raw: str) -> str:
    email = raw.strip().lower() if isinstance(raw, str) else ""
    if len(email) > EMAIL_MAX_LENGTH or not _EMAIL.fullmatch(email):
        raise InvalidAccount("email must be a valid email address")
    return email


def check_password_policy(password: str) -> None:
    low, high = PASSWORD_LENGTH
    if not isinstance(password, str) or not low <= len(password) <= high:
        raise InvalidAccount(f"password must be {low} to {high} characters")


def check_pin_policy(pin: str) -> None:
    """Four digits, and not one of the guesses tried first (1111, 1234, 4321)."""
    if not isinstance(pin, str) or not PIN.fullmatch(pin):
        raise InvalidAccount("PIN must be exactly 4 digits")
    if len(set(pin)) == 1 or pin in _DIGITS or pin in _DIGITS[::-1]:
        raise InvalidAccount("choose a PIN that is harder to guess")


CREDIT_PROFILE_CHOICES: dict[str, frozenset[str]] = {
    "residence_years": frozenset({"under_2", "2_4", "4_6", "6_8", "8_10", "over_10"}),
    "home_owner": frozenset({"self", "family", "landlord", "other"}),
    "relationship_status": frozenset({"single", "married", "divorced", "widowed"}),
    "dependants": frozenset({"0", "1", "2", "3", "4", "1_2", "3_4", "5_plus"}),
    "in_school": frozenset({"full_time", "part_time", "no"}),
    "education": frozenset(
        {"none", "primary", "secondary", "vocational", "tertiary", "postgraduate"}
    ),
    "employment": frozenset(
        {
            "full_time",
            "part_time",
            "self_employed",
            "national_service",
            "unemployed",
            "civil_servant",
            "student",
            "retired",
        }
    ),
    "job_years": frozenset({"under_2", "2_4", "4_6", "6_8", "8_10", "over_10"}),
    "pay_frequency": frozenset({"daily", "weekly", "twice_monthly", "monthly"}),
    "income_band": frozenset({"under_350k", "350k_700k", "700k_1m", "1m_2m", "over_2m"}),
    "borrowed_last_year": frozenset({"no_but_before", "paid_off", "still_owe", "never"}),
    "family_relationship": frozenset({"parent", "spouse", "child", "sibling"}),
    "heard_from": frozenset(
        {"friend_family", "x", "instagram", "tiktok", "youtube", "facebook", "ads", "other"}
    ),
}
# Asked by older app versions only; the current app (Figma Q1-Q3) leaves them out.
_OPTIONAL_CHOICES = frozenset({"in_school", "job_years", "family_relationship"})
_OPTIONAL_TEXT = frozenset({"job_role"})
_CREDIT_PROFILE_TEXT = {
    "job_role": (2, 100),
    "industry": (2, 60),
}
_CREDIT_PROFILE_NAMES = ("family_name",)


def parse_credit_profile(
    fields: Mapping[str, object], own_numbers: Collection[str | None]
) -> dict[str, str]:
    """A borrower's self-declared answers. Staff read them; no credit rule uses them yet.

    `own_numbers` are the borrower's own numbers (sign-in phone, mobile money number) in any
    stored form; a contact may not be one of them.
    """
    answers: dict[str, str] = {}
    for name, allowed in CREDIT_PROFILE_CHOICES.items():
        value = fields.get(name)
        if value is None and name in _OPTIONAL_CHOICES:
            continue
        if not isinstance(value, str) or value not in allowed:
            raise InvalidAccount(f"{name} is not one of the offered answers", field=name)
        answers[name] = value
    for name, (low, high) in _CREDIT_PROFILE_TEXT.items():
        if fields.get(name) is None and name in _OPTIONAL_TEXT:
            continue
        answers[name] = _clean(fields.get(name), name, low, high)
    for name in _CREDIT_PROFILE_NAMES:
        answers[name] = _clean_name(fields.get(name), name)
    mine = {f"+{n.removeprefix('+')}" for n in own_numbers if n}
    name = "family_phone"
    value = fields.get(name)
    try:
        number = normalise_login_phone(value if isinstance(value, str) else "")
    except InvalidAccount as error:
        raise InvalidAccount(str(error), field=name) from None
    if number in mine:
        raise InvalidAccount("a contact must be someone else's number", field=name)
    answers[name] = number
    other = fields.get("other_income")
    if other is not None and not isinstance(other, str):
        raise InvalidAccount("other_income must be text")
    if isinstance(other, str) and other.strip():
        answers["other_income"] = _clean(other, "other_income", 2, 300)
    contact_email = fields.get("email")
    if isinstance(contact_email, str) and contact_email.strip():
        answers["email"] = normalise_email(contact_email)
    return answers


def generate_invite_code() -> str:
    """A cryptographically random, opaque borrower invite code like `LW-7K4M9P`."""
    suffix = "".join(secrets.choice(INVITE_CODE_ALPHABET) for _ in range(INVITE_CODE_LENGTH))
    return f"{INVITE_CODE_PREFIX}{suffix}"


def normalise_invite_code(raw: str) -> str:
    code = raw.strip().upper() if isinstance(raw, str) else ""
    if len(code) == 8 and code.startswith("LW") and code[2:].isalnum():
        code = f"LW-{code[2:]}"
    if not INVITE_CODE.fullmatch(code):
        raise InvalidAccount("invite code must look like LW-XXXXXX")
    return code


def normalise_referral_code(raw: str) -> str:
    code = raw.strip().upper() if isinstance(raw, str) else ""
    if len(code) == 8 and code.startswith("LW") and code[2:].isalnum():
        code = f"LW-{code[2:]}"
    if not REFERRAL_CODE.fullmatch(code):
        raise InvalidAccount("referral code must be 3 to 32 letters, digits or hyphens")
    return code


def mask_phone(login_phone: str) -> str:
    """A friend's number with the middle hidden, such as 0772•••456."""
    local = f"0{login_phone.removeprefix('+256')}"
    return f"{local[:4]}\u2022\u2022\u2022{local[-3:]}"


def normalise_login_phone(raw: str) -> str:
    """A Uganda mobile number in the forms people type, as +2567XXXXXXXX."""
    digits = re.sub(r"[\s-]", "", raw) if isinstance(raw, str) else ""
    if digits.startswith("07"):
        digits = f"+256{digits[1:]}"
    elif digits.startswith("256"):
        digits = f"+{digits}"
    if not LOGIN_PHONE.fullmatch(digits):
        raise InvalidAccount("phone number must be a Uganda mobile number like 0772123456")
    return digits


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
    """A newly typed person's name (ADR 0022): letters and name punctuation, 2-100 characters."""
    return _clean_name(raw, "full_name")


def _stored_full_name(raw: str) -> str:
    """A name as stored earlier (whitespace and length only, so older rows still load)."""
    name = " ".join(raw.split()) if isinstance(raw, str) else ""
    if not FULL_NAME_LENGTH[0] <= len(name) <= FULL_NAME_LENGTH[1]:
        raise InvalidAccount("full_name must be 2 to 100 characters", field="full_name")
    return name


def parse_mobile_money_number(raw: object) -> str:
    """An MTN or Airtel Uganda number in any typed form, as stored: `2567XXXXXXXX`."""
    try:
        number = normalise_mobile_money_number(raw)  # type: ignore[arg-type]
    except UnsupportedNumber as error:
        raise InvalidAccount(str(error), field="mobile_money_number") from None
    return number.removeprefix("+")


def parse_nationality(raw: object) -> str:
    """Only citizens hold the CM/CF National ID that KYC needs (ADR 0022 decision 9)."""
    value = " ".join(raw.split()).lower() if isinstance(raw, str) else ""
    if value not in _NATIONALITY_ALIASES:
        raise InvalidAccount("nationality must be Ugandan", field="profile.nationality")
    return NATIONALITY


def digest(secret: str) -> str:
    """SHA-256 of a high-entropy random token. Only the digest is ever stored."""
    return hashlib.sha256(secret.encode()).hexdigest()


def email_code_digest(account_id: UUID, code: str) -> str:
    """SHA-256 of a 6-digit email code, bound to its account so equal codes never match."""
    return hashlib.sha256(f"{account_id}:{code}".encode()).hexdigest()


class CodePurpose(StrEnum):
    """What an emailed 6-digit code proves; a code for one purpose never redeems for another."""

    VERIFY_EMAIL = "verify_email"
    RESET_PASSWORD = "reset_password"


class PasswordAlreadySet(DomainError):
    """A first password was set on an account that already has one."""


@dataclass(frozen=True, slots=True)
class EmailCode:
    """The 6-digit code most recently emailed to an account (only its digest).

    Either a sign-up code (`verify_email`) or a password recovery code (`reset_password`); an
    account holds one at a time. Valid for 15 minutes and 5 wrong guesses; a correct guess
    consumes it. A new code replaces the old one.
    """

    code_digest: str
    issued_at: datetime
    expires_at: datetime
    attempts: int = 0
    purpose: CodePurpose = CodePurpose.VERIFY_EMAIL

    def __post_init__(self) -> None:
        object.__setattr__(self, "issued_at", require_utc(self.issued_at, "issued_at"))
        object.__setattr__(self, "expires_at", require_utc(self.expires_at, "expires_at"))
        if not self.code_digest:
            raise InvalidAccount("an email code needs its digest")
        if not 0 <= self.attempts <= EMAIL_CODE_MAX_ATTEMPTS:
            raise InvalidAccount(f"attempts must be 0 to {EMAIL_CODE_MAX_ATTEMPTS}")
        if not isinstance(self.purpose, CodePurpose):
            raise InvalidAccount("an email code needs a known purpose")

    @classmethod
    def issue(
        cls, code_digest: str, at: datetime, purpose: CodePurpose = CodePurpose.VERIFY_EMAIL
    ) -> EmailCode:
        at = require_utc(at, "at")
        return cls(code_digest, at, at + EMAIL_CODE_TTL, purpose=purpose)

    def usable(self, at: datetime) -> bool:
        return self.attempts < EMAIL_CODE_MAX_ATTEMPTS and at < self.expires_at

    def matches(self, code_digest: str) -> bool:
        return hmac.compare_digest(self.code_digest, code_digest)

    def may_resend(self, at: datetime) -> bool:
        return at >= self.issued_at + EMAIL_CODE_RESEND_AFTER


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


class EmploymentStatus(StrEnum):
    EMPLOYED = "employed"
    SELF_EMPLOYED = "self_employed"
    STUDENT = "student"
    UNEMPLOYED = "unemployed"
    OTHER = "other"


class Gender(StrEnum):
    MALE = "male"
    FEMALE = "female"


class IncomeSource(StrEnum):
    SALARY = "salary"
    BUSINESS = "business"
    FARMING = "farming"
    REMITTANCES = "remittances"
    PENSION = "pension"
    OTHER = "other"


def _text(raw: object, name: str, low: int, high: int) -> str:
    """Whitespace collapsed to single spaces, then `low` to `high` characters."""
    value = " ".join(raw.split()) if isinstance(raw, str) else ""
    if not low <= len(value) <= high:
        raise InvalidAccount(f"{name} must be {low} to {high} characters")
    return value


def _choice[E: StrEnum](enum: type[E], raw: object, name: str) -> E:
    for member in enum:
        if member.value == raw:
            return member
    raise InvalidAccount(f"{name} must be one of {[e.value for e in enum]}")


def parse_monthly_income(raw: object) -> Money:
    """A JSON decimal string of whole Uganda shillings, e.g. "1200000"."""
    value = raw.strip() if isinstance(raw, str) else ""
    if not _WHOLE_SHILLINGS.fullmatch(value):
        raise InvalidAccount('monthly_income must be a whole number of shillings, like "1200000"')
    return Money(Decimal(value), PROFILE_CURRENCY)


def _typed_employer(raw: object) -> str | None:
    """Cleaned employer text, blank as None; other types are rejected in `__post_init__`."""
    if not isinstance(raw, str):
        return cast("str | None", raw)
    return _clean(raw, "employer", 0, 150, field="profile.employer") or None


@dataclass(frozen=True, slots=True)
class BorrowerProfile:
    """Where the borrower lives and how they earn, as they declared it during onboarding.

    Self-declared and unverified: an income proof upload (identity documents) supports it, and
    no credit rule reads it yet. Work and income are optional here because the mobile app asks
    for them on the loan application instead (ADR 0008).
    """

    nationality: str
    district: str
    address: str  # village, parish or area
    employment_status: EmploymentStatus | None
    occupation: str | None
    employer: str | None
    income_source: IncomeSource | None
    monthly_income: Money | None  # UGX, whole shillings
    gender: Gender | None = None
    # Where the borrower stood when they tapped "Use my current location" (WGS 84).
    home_latitude: float | None = None
    home_longitude: float | None = None

    def __post_init__(self) -> None:
        _check_pin(self.home_latitude, self.home_longitude)
        object.__setattr__(self, "nationality", _text(self.nationality, "nationality", 2, 60))
        object.__setattr__(self, "district", _text(self.district, "district", 2, 60))
        object.__setattr__(self, "address", _text(self.address, "address", 2, 200))
        if self.employment_status is not None:
            object.__setattr__(
                self,
                "employment_status",
                _choice(EmploymentStatus, self.employment_status, "employment_status"),
            )
        if self.occupation is not None:
            object.__setattr__(self, "occupation", _text(self.occupation, "occupation", 2, 100))
        if self.gender is not None:
            object.__setattr__(self, "gender", _choice(Gender, self.gender, "gender"))
        employer = self.employer
        if employer is not None:
            if not isinstance(employer, str):
                raise InvalidAccount("employer must be text or null")
            employer = " ".join(employer.split()) or None
            if employer is not None and len(employer) > 150:
                raise InvalidAccount("employer must be at most 150 characters")
        object.__setattr__(self, "employer", employer)
        if self.income_source is not None:
            object.__setattr__(
                self, "income_source", _choice(IncomeSource, self.income_source, "income_source")
            )
        income = self.monthly_income
        if income is None:
            return
        if not isinstance(income, Money) or income.currency != PROFILE_CURRENCY:
            raise InvalidAccount(f"monthly_income must be an amount in {PROFILE_CURRENCY}")
        if not Decimal(0) <= income.amount <= MAX_MONTHLY_INCOME:
            raise InvalidAccount(
                f"monthly_income must be between 0 and {MAX_MONTHLY_INCOME} {PROFILE_CURRENCY}"
            )

    @classmethod
    def parse(cls, fields: Mapping[str, object]) -> BorrowerProfile:
        """Build from request primitives; `monthly_income` is a decimal string.

        Typed text is cleaned (ADR 0022); the district is stored upper case, as the district
        list writes it. Whether it is a known district is the application's check.
        """
        return cls(
            nationality=parse_nationality(fields.get("nationality")),
            district=_clean(
                fields.get("district"), "district", 2, 60, field="profile.district"
            ).upper(),
            address=_clean(fields.get("address"), "address", 2, 200, field="profile.address"),
            employment_status=(
                None
                if fields.get("employment_status") is None
                else _choice(EmploymentStatus, fields.get("employment_status"), "employment_status")
            ),
            occupation=(
                None
                if fields.get("occupation") is None
                else _clean(
                    fields.get("occupation"), "occupation", 2, 100, field="profile.occupation"
                )
            ),
            employer=_typed_employer(fields.get("employer")),
            income_source=(
                None
                if fields.get("income_source") is None
                else _choice(IncomeSource, fields.get("income_source"), "income_source")
            ),
            monthly_income=(
                None
                if fields.get("monthly_income") is None
                else parse_monthly_income(fields.get("monthly_income"))
            ),
            gender=(
                None
                if fields.get("gender") is None
                else _choice(Gender, fields.get("gender"), "gender")
            ),
            home_latitude=_coordinate(fields.get("home_latitude"), "home_latitude"),
            home_longitude=_coordinate(fields.get("home_longitude"), "home_longitude"),
        )


# Uganda with a small margin; a pin outside it is a mistake, not a home.
_UGANDA_LAT = (-1.8, 4.5)
_UGANDA_LNG = (29.3, 35.3)


def _coordinate(raw: object, name: str) -> float | None:
    if raw is None:
        return None
    if isinstance(raw, bool) or not isinstance(raw, int | float):
        raise InvalidAccount(f"{name} must be a number", field=f"profile.{name}")
    return round(float(raw), 6)


def _check_pin(lat: float | None, lng: float | None) -> None:
    if (lat is None) != (lng is None):
        raise InvalidAccount(
            "home_latitude and home_longitude go together", field="profile.home_latitude"
        )
    if lat is None or lng is None:
        return
    if not (_UGANDA_LAT[0] <= lat <= _UGANDA_LAT[1] and _UGANDA_LNG[0] <= lng <= _UGANDA_LNG[1]):
        raise InvalidAccount("the home pin must be in Uganda", field="profile.home_latitude")


@dataclass(frozen=True, slots=True)
class Onboarding:
    """The borrower's onboarding answers.

    `profile` is None only for onboardings recorded before the borrower profile existed
    (migration 0010); those required only `LEGACY_REQUIRED_CONSENTS`. Every new or repeated
    onboarding goes through `Account.complete_onboarding`, which always records a profile.
    """

    full_name: str
    mobile_money_number: str
    consents: tuple[Consent, ...]
    completed_at: datetime
    profile: BorrowerProfile | None = None

    def __post_init__(self) -> None:
        object.__setattr__(self, "full_name", _stored_full_name(self.full_name))
        if not isinstance(self.mobile_money_number, str) or not UGANDA_MSISDN.fullmatch(
            self.mobile_money_number
        ):
            raise InvalidAccount(
                "mobile_money_number must be a Uganda number like 2567XXXXXXXX",
                field="mobile_money_number",
            )
        if self.profile is not None and not isinstance(self.profile, BorrowerProfile):
            raise InvalidAccount("profile must be a BorrowerProfile")
        by_kind = {c.kind: c for c in self.consents}
        required = LEGACY_REQUIRED_CONSENTS if self.profile is None else REQUIRED_CONSENTS
        for kind in required:
            if kind not in by_kind or not by_kind[kind].granted:
                raise InvalidAccount(f"consent {kind} is required")
        object.__setattr__(self, "completed_at", require_utc(self.completed_at, "completed_at"))

    def consent(self, kind: str) -> Consent | None:
        return next((c for c in self.consents if c.kind == kind), None)


@dataclass(slots=True)
class Account:
    """A person who can sign in: a borrower (role `borrower`) or staff (staff roles only)."""

    id: UUID
    email: str | None  # None only for a borrower who registered with a phone number
    email_verified: bool
    roles: frozenset[str]
    created_at: datetime
    password_hash: str | None = None
    password_failures: int = 0
    password_locked_until: datetime | None = None
    google_subject: str | None = None
    display_name: str | None = None
    onboarding: Onboarding | None = None
    version: int = 0
    active: bool = True
    invited_at: datetime | None = None  # staff: when the invite was issued
    activated_at: datetime | None = None  # staff: when the password was first set
    last_sign_in_at: datetime | None = None
    email_code: EmailCode | None = None
    phone_verified_number: str | None = None
    phone_verified_at: datetime | None = None
    login_phone: str | None = None  # the SMS-proven number a borrower signs in with
    invite_code: str | None = None  # server-generated opaque code shared with friends (borrowers)
    referral_code: str | None = None  # verified inviter code entered at sign-up; no rewards yet
    pin_hash: str | None = None
    pin_failed_attempts: int = 0
    pin_locked_until: datetime | None = None
    marketing_opt_in: bool = False
    credit_profile: dict[str, str] | None = None

    def __post_init__(self) -> None:
        if self.email is not None:
            self.email = normalise_email(self.email)
        elif self.login_phone is None:
            raise InvalidAccount("an account needs an email or a login phone")
        if self.login_phone is not None:
            self.login_phone = normalise_login_phone(self.login_phone)
            if self.roles != frozenset({BORROWER_ROLE}):
                raise InvalidAccount("only borrowers sign in with a phone number")
        if self.invite_code is not None:
            self.invite_code = normalise_invite_code(self.invite_code)
            if self.roles != frozenset({BORROWER_ROLE}):
                raise InvalidAccount("only borrower accounts have an invite code")
        self.created_at = require_utc(self.created_at, "created_at")
        self.roles = frozenset(self.roles)
        if BORROWER_ROLE in self.roles and len(self.roles) > 1:
            raise InvalidAccount("an account is a borrower or staff, never both")
        if (self.phone_verified_number is None) != (self.phone_verified_at is None):
            raise InvalidAccount("phone verification needs both a number and timestamp")
        if self.phone_verified_number is not None and (
            self.onboarding is None
            or self.phone_verified_number != f"+{self.onboarding.mobile_money_number}"
        ):
            raise InvalidAccount("phone verification must match onboarding")
        for name in (
            "invited_at",
            "activated_at",
            "last_sign_in_at",
            "phone_verified_at",
            "pin_locked_until",
            "password_locked_until",
        ):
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
        self.record_password_success()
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
        self.email_code = None

    def issue_email_code(
        self, code_digest: str, at: datetime, purpose: CodePurpose = CodePurpose.VERIFY_EMAIL
    ) -> None:
        """Replace any earlier code (of either purpose) with a fresh one."""
        self.email_code = EmailCode.issue(code_digest, at, purpose)

    def redeem_email_code(
        self, code_digest: str, at: datetime, purpose: CodePurpose = CodePurpose.VERIFY_EMAIL
    ) -> bool:
        """Spend one guess. A match within expiry consumes the code.

        A sign-up code also verifies the email; a recovery code only proves the guesser reads
        the inbox (the caller then issues a reset token). A wrong guess counts towards the
        limit; an expired or exhausted code, or one issued for another purpose, never matches.
        """
        code = self.email_code
        if code is None or code.purpose is not purpose or not code.usable(at):
            return False
        if not code.matches(code_digest):
            self.email_code = replace(code, attempts=code.attempts + 1)
            return False
        if purpose is CodePurpose.VERIFY_EMAIL:
            self.verify_email()
        else:
            self.email_code = None
        return True

    def reset_password(self, password_hash: str) -> None:
        """Replace the password after a recovery code and reset token proved the inbox."""
        if not password_hash:
            raise InvalidAccount("password hash is required")
        self.password_hash = password_hash
        self.email_code = None
        self.record_password_success()

    def password_locked(self, now: datetime) -> bool:
        return self.password_locked_until is not None and now < self.password_locked_until

    def record_password_failure(self, now: datetime) -> None:
        """Count a wrong password; the fifth in a row locks sign-in for 15 minutes."""
        now = require_utc(now, "now")
        self.password_failures += 1
        if self.password_failures >= PASSWORD_MAX_ATTEMPTS:
            self.password_failures = 0
            self.password_locked_until = now + PASSWORD_LOCK

    def record_password_success(self) -> None:
        self.password_failures = 0
        self.password_locked_until = None

    def set_first_password(self, password_hash: str) -> None:
        """A borrower who signed up by email code, or with Google, chooses a password once."""
        if self.password_hash is not None:
            raise PasswordAlreadySet("this account already has a password")
        if not password_hash:
            raise InvalidAccount("password hash is required")
        self.password_hash = password_hash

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

    @property
    def email_address(self) -> str:
        """The email of an account reached through email: staff, or an email sign-up."""
        if self.email is None:
            raise InvalidAccount("this account has no email address")
        return self.email

    @classmethod
    def register_with_phone(
        cls,
        *,
        id: UUID,
        phone: str,
        pin_hash: str,
        at: datetime,
        invite_code: str | None = None,
        referral_code: str | None = None,
        marketing_opt_in: bool = False,
    ) -> Account:
        """A borrower whose number was just proven by SMS, with no email or password."""
        return cls(
            id=id,
            email=None,
            email_verified=False,
            roles=frozenset({BORROWER_ROLE}),
            created_at=at,
            login_phone=phone,
            invite_code=invite_code or generate_invite_code(),
            referral_code=referral_code,
            pin_hash=pin_hash,
            marketing_opt_in=marketing_opt_in,
        )

    def pin_locked(self, at: datetime) -> bool:
        return self.pin_locked_until is not None and at < self.pin_locked_until

    def record_pin_failure(self, at: datetime) -> None:
        """Count a wrong PIN; the fifth in a row locks PIN entry for 15 minutes."""
        at = require_utc(at, "at")
        self.pin_failed_attempts += 1
        if self.pin_failed_attempts >= PIN_MAX_ATTEMPTS:
            self.pin_failed_attempts = 0
            self.pin_locked_until = at + PIN_LOCK

    def record_pin_success(self) -> None:
        self.pin_failed_attempts = 0
        self.pin_locked_until = None

    def change_pin(self, pin_hash: str) -> None:
        """Set a new PIN; any lock ends with it."""
        self.pin_hash = pin_hash
        self.record_pin_success()

    def verify_phone(self, number: str, *, at: datetime) -> None:
        at = require_utc(at, "phone_verified_at")
        if self.roles != frozenset({BORROWER_ROLE}) or not self.active:
            raise InvalidAccount("only active borrowers can verify a phone")
        if self.onboarding is None or f"+{self.onboarding.mobile_money_number}" != number:
            raise InvalidAccount("verified phone must match your onboarding number")
        if re.fullmatch(r"\+[1-9][0-9]{7,14}", number) is None:
            raise InvalidAccount("phone must use international format")
        self.phone_verified_number = number
        self.phone_verified_at = at

    def complete_onboarding(
        self,
        *,
        full_name: str,
        mobile_money_number: str,
        consents: dict[str, bool],
        notice_versions: dict[str, str],
        profile: BorrowerProfile,
        at: datetime,
        identity_locked: bool = False,
    ) -> tuple[str, ...]:
        """Record the profile and consents; returns the names of the fields that changed.

        Re-submitting keeps a consent's first timestamp unless the answer or the notice version
        changed. The name and payout number are new input (cleaned and normalised, ADR 0022);
        while the identity is pending or verified (`identity_locked`) they may not change. A
        phone sign-in account is paid out to the number it signs in with.
        """
        at = require_utc(at, "at")
        if not isinstance(profile, BorrowerProfile):
            raise InvalidAccount("a borrower profile is required")
        name = check_full_name(full_name)
        number = parse_mobile_money_number(mobile_money_number)
        if self.login_phone is not None and f"+{number}" != self.login_phone:
            raise PayoutNumberMismatch(
                "Use the number you sign in with as your mobile money number.",
                field="mobile_money_number",
            )
        previous = self.onboarding
        if (
            identity_locked
            and previous is not None
            and (name != previous.full_name or number != previous.mobile_money_number)
        ):
            raise ProfileLocked(
                "Your name and mobile money number cannot change after you send your ID "
                "for checking. Contact support to correct them."
            )
        recorded: list[Consent] = []
        for kind in CONSENT_KINDS:
            granted = consents.get(kind)
            if not isinstance(granted, bool):
                raise InvalidAccount(f"consent {kind} must be true or false")
            earlier = None if previous is None else previous.consent(kind)
            version = notice_versions[kind]
            if (
                earlier is not None
                and earlier.granted == granted
                and earlier.notice_version == version
            ):
                recorded.append(earlier)
            else:
                recorded.append(Consent(kind, granted, at, version))
        changed: tuple[str, ...] = ()
        if previous is not None:
            before = {
                "full_name": previous.full_name,
                "mobile_money_number": previous.mobile_money_number,
                "profile": previous.profile,
                "consents": previous.consents,
            }
            after = {
                "full_name": name,
                "mobile_money_number": number,
                "profile": profile,
                "consents": tuple(recorded),
            }
            changed = tuple(key for key in before if before[key] != after[key])
        self.onboarding = Onboarding(
            full_name=name,
            mobile_money_number=number,
            consents=tuple(recorded),
            completed_at=at if previous is None else previous.completed_at,
            profile=profile,
        )
        self.display_name = self.onboarding.full_name
        self.marketing_opt_in = consents["marketing"]
        if self.phone_verified_number != f"+{self.onboarding.mobile_money_number}":
            self.phone_verified_number = None
            self.phone_verified_at = None
        return changed

    def set_marketing(self, subscribed: bool, *, notice_version: str, at: datetime) -> None:
        """Subscribe to or leave marketing; the marketing consent record follows (ADR 0022)."""
        at = require_utc(at, "at")
        self.marketing_opt_in = subscribed
        onboarding = self.onboarding
        if onboarding is None:
            return
        earlier = onboarding.consent("marketing")
        if earlier is not None and earlier.granted == subscribed:
            return
        consents = tuple(c for c in onboarding.consents if c.kind != "marketing")
        self.onboarding = replace(
            onboarding, consents=(*consents, Consent("marketing", subscribed, at, notice_version))
        )

    @property
    def payout_number(self) -> str | None:
        """The proven number money may be sent to: the sign-in phone, else a verified phone."""
        return self.login_phone or self.phone_verified_number


class TokenPurpose(StrEnum):
    """What a single-use emailed token may be redeemed for; one can never stand in for another."""

    VERIFY_EMAIL = "verify_email"
    SET_PASSWORD = "set_password"
    RESET_PASSWORD = "reset_password"


_TOKEN_TTL = {
    TokenPurpose.VERIFY_EMAIL: VERIFICATION_TTL,
    TokenPurpose.SET_PASSWORD: INVITE_TTL,
    TokenPurpose.RESET_PASSWORD: RESET_TOKEN_TTL,
}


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
