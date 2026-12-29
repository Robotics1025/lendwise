"""PostgreSQL identity storage (schema `identity`). Tables match migrations 0003-5, 0008,
0010-17, 0019, 0022, 0023 and 0029.

One transaction per unit of work: statements run on the unit of work's connection and become
visible only on `commit()`. Unique violations (email, Google subject) surface as `Conflict`;
account updates use optimistic concurrency on `version`.
"""

from __future__ import annotations

from collections.abc import Collection, Mapping, Sequence
from datetime import UTC, datetime
from decimal import Decimal
from types import TracebackType
from typing import Any, Self
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Engine,
    ForeignKey,
    Identity,
    Index,
    Integer,
    LargeBinary,
    MetaData,
    PrimaryKeyConstraint,
    Row,
    String,
    Table,
    Text,
    UniqueConstraint,
    delete,
    exists,
    false,
    func,
    insert,
    or_,
    select,
    text,
    true,
    tuple_,
    update,
)
from sqlalchemy.dialects.postgresql import ARRAY, CHAR, JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError

from lending.identity.application.errors import NIN_IN_USE_DETAIL, NinInUse
from lending.identity.application.ports import (
    AuditEntry,
    AuditRecord,
    CustomerPosition,
    ReviewPosition,
    StaffPosition,
)
from lending.identity.domain.account import (
    BORROWER_ROLE,
    STAFF_ROLES,
    Account,
    BorrowerProfile,
    CodePurpose,
    Consent,
    EmailCode,
    EmploymentStatus,
    Gender,
    IncomeSource,
    Onboarding,
    Session,
    TokenPurpose,
    VerificationToken,
)
from lending.identity.domain.avatar import Avatar
from lending.identity.domain.customer_search import CustomerQuery
from lending.identity.domain.payment_methods import PaymentMethod
from lending.identity.domain.verification import (
    PDF_KINDS,
    ContentType,
    DocumentKind,
    IdentityDetails,
    IdentityDocument,
    IdentityStatus,
    IdentityVerification,
    Review,
    ReviewOutcome,
)
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord
from lending.shared.domain.mobile_money import MobileNetwork
from lending.shared.domain.model import DomainEvent
from lending.shared.domain.money import Money
from lending.shared.infrastructure.outbox_feed import PostgresOutboxFeed, event_payload

SCHEMA = "identity"
UNIQUE_VIOLATION = "23505"
# Partial unique indexes: one pending or verified identity per NIN / card (ADR 0022).
NIN_INDEXES = frozenset({"uq_identity_verifications_nin", "uq_identity_verifications_card"})
_HOLDS_ID = "status IN ('pending', 'verified')"

metadata = MetaData(schema=SCHEMA)

_EMAIL_CODE_TOGETHER = (
    "(email_code_digest IS NULL AND email_code_issued_at IS NULL"
    " AND email_code_expires_at IS NULL AND email_code_attempts IS NULL"
    " AND email_code_purpose IS NULL)"
    " OR (email_code_digest IS NOT NULL AND email_code_issued_at IS NOT NULL"
    " AND email_code_expires_at > email_code_issued_at"
    " AND email_code_attempts BETWEEN 0 AND 5"
    " AND email_code_purpose IS NOT NULL"
    " AND email_code_purpose IN ('verify_email', 'reset_password'))"
)

# Sign-in codes texted by our SMS provider (ADR 0034): only an HMAC of each code is kept.
phone_codes = Table(
    "phone_codes",
    metadata,
    Column("id", PG_UUID(as_uuid=True), primary_key=True),
    Column("phone", Text, nullable=False),
    Column("digest", Text, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("expires_at", DateTime(timezone=True), nullable=False),
    Column("attempts", Integer, nullable=False),
    Column("used", Boolean, nullable=False),
    Index("ix_phone_codes_phone_created", "phone", "created_at"),
    Index("ix_phone_codes_created", "created_at"),
)

accounts = Table(
    "accounts",
    metadata,
    Column("id", PG_UUID(as_uuid=True), primary_key=True),
    Column("email", Text, nullable=True, unique=True),
    Column("email_verified", Boolean, nullable=False),
    Column("roles", ARRAY(Text), nullable=False),
    Column("password_hash", Text, nullable=True),
    Column("password_failures", Integer, nullable=False, server_default=text("0")),
    Column("password_locked_until", DateTime(timezone=True), nullable=True),
    Column("google_subject", Text, nullable=True, unique=True),
    Column("phone_verified_number", Text, nullable=True),
    Column("phone_verified_at", DateTime(timezone=True), nullable=True),
    Column("display_name", Text, nullable=True),
    Column("onboarding", JSONB(none_as_null=True), nullable=True),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("version", Integer, nullable=False),
    Column("active", Boolean, nullable=False, server_default=true()),
    Column("invited_at", DateTime(timezone=True), nullable=True),
    Column("activated_at", DateTime(timezone=True), nullable=True),
    Column("last_sign_in_at", DateTime(timezone=True), nullable=True),
    # The latest emailed sign-up code, digest only (migration 0011).
    Column("email_code_digest", CHAR(64), nullable=True),
    Column("email_code_issued_at", DateTime(timezone=True), nullable=True),
    Column("email_code_expires_at", DateTime(timezone=True), nullable=True),
    Column("email_code_attempts", Integer, nullable=True),
    # Sign-up or password recovery code (migration 0012).
    Column("email_code_purpose", String(16), nullable=True),
    # Phone sign-in (migration 0014).
    Column("login_phone", Text, nullable=True, unique=True),
    Column("invite_code", Text, nullable=True, unique=True),
    Column("referral_code", Text, nullable=True),
    Column("pin_hash", Text, nullable=True),
    Column("pin_failed_attempts", Integer, nullable=False, server_default=text("0")),
    Column("pin_locked_until", DateTime(timezone=True), nullable=True),
    Column("marketing_opt_in", Boolean, nullable=False, server_default=false()),
    Column("credit_profile", JSONB(none_as_null=True), nullable=True),
    CheckConstraint("email IS NOT NULL OR login_phone IS NOT NULL", name="ck_accounts_sign_in"),
    Index("ix_accounts_referral_code", "referral_code"),
    CheckConstraint(_EMAIL_CODE_TOGETHER, name="ck_accounts_email_code"),
    # A borrower or staff, never both (the domain enforces the same rule).
    CheckConstraint(
        "NOT ('borrower' = ANY(roles) AND cardinality(roles) > 1)",
        name="ck_accounts_roles_exclusive",
    ),
)

verification_tokens = Table(
    "email_verification_tokens",
    metadata,
    Column("token_hash", CHAR(64), primary_key=True),
    Column("account_id", PG_UUID(as_uuid=True), ForeignKey(accounts.c.id), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("expires_at", DateTime(timezone=True), nullable=False),
    Column("used_at", DateTime(timezone=True), nullable=True),
    Column("purpose", String(16), nullable=False, server_default=text("'verify_email'")),
    Index("ix_email_verification_tokens_account", "account_id"),
    CheckConstraint(
        "purpose IN ('verify_email', 'set_password', 'reset_password')",
        name="ck_email_verification_tokens_purpose",
    ),
)

sessions = Table(
    "sessions",
    metadata,
    Column("token_hash", CHAR(64), primary_key=True),
    Column("account_id", PG_UUID(as_uuid=True), ForeignKey(accounts.c.id), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("expires_at", DateTime(timezone=True), nullable=False),
    Column("revoked_at", DateTime(timezone=True), nullable=True),
    Column("last_seen_at", DateTime(timezone=True), nullable=True),
    Index("ix_sessions_account", "account_id"),
)

email_log = Table(
    "email_log",
    metadata,
    Column("id", BigInteger, Identity(always=True), primary_key=True),
    Column("email", Text, nullable=False),
    Column("sent_at", DateTime(timezone=True), nullable=False),
    Index("ix_email_log_email_sent", "email", "sent_at"),
)


_VERIFICATION_STATUSES = ", ".join(f"'{s.value}'" for s in IdentityStatus)
_DOCUMENT_KINDS = ", ".join(f"'{k.value}'" for k in DocumentKind)
_PDF_KINDS = ", ".join(f"'{k.value}'" for k in sorted(PDF_KINDS))
# A JPEG has positive dimensions; a PDF (allowed kinds only) has none.
_DOCUMENT_SHAPE = (
    "size_bytes > 0 AND ("
    "(content_type = 'image/jpeg' AND coalesce(width, 0) > 0 AND coalesce(height, 0) > 0)"
    f" OR (content_type = 'application/pdf' AND kind IN ({_PDF_KINDS})"
    " AND width IS NULL AND height IS NULL))"
)

identity_verifications = Table(
    "identity_verifications",
    metadata,
    Column("account_id", PG_UUID(as_uuid=True), ForeignKey(accounts.c.id), primary_key=True),
    Column("status", String(16), nullable=False),
    Column("nin", Text, nullable=True),
    Column("card_number", Text, nullable=True),
    Column("date_of_birth", Date, nullable=True),
    Column("submitted_at", DateTime(timezone=True), nullable=True),
    Column("review_outcome", String(8), nullable=True),
    Column("review_reason_code", Text, nullable=True),
    Column("review_note", Text, nullable=True),
    Column("reviewed_by", Text, nullable=True),
    Column("reviewed_at", DateTime(timezone=True), nullable=True),
    Column("version", Integer, nullable=False),
    CheckConstraint(
        f"status IN ({_VERIFICATION_STATUSES})", name="ck_identity_verifications_status"
    ),
    CheckConstraint("version > 0", name="ck_identity_verifications_version_positive"),
    CheckConstraint(
        "nin IS NULL OR nin ~ '^C[MF][A-Z0-9]{12}$'", name="ck_identity_verifications_nin"
    ),
    CheckConstraint(
        "card_number IS NULL OR card_number ~ '^[0-9]{9}$'",
        name="ck_identity_verifications_card_number",
    ),
    # Oldest-first review queue (keyset pagination on submitted_at, account_id).
    Index("ix_identity_verifications_queue", "status", "submitted_at", "account_id"),
)
Index(
    "uq_identity_verifications_nin",
    func.upper(identity_verifications.c.nin),
    unique=True,
    postgresql_where=text(_HOLDS_ID),
)
Index(
    "uq_identity_verifications_card",
    identity_verifications.c.card_number,
    unique=True,
    postgresql_where=text(_HOLDS_ID),
)

identity_documents = Table(
    "identity_documents",
    metadata,
    Column("account_id", PG_UUID(as_uuid=True), ForeignKey(accounts.c.id), nullable=False),
    Column("kind", String(16), nullable=False),
    # Names the encrypted blob in the document store; the image itself is never in the database.
    Column("storage_key", Text, nullable=False, unique=True),
    Column("uploaded_at", DateTime(timezone=True), nullable=False),
    Column("size_bytes", Integer, nullable=False),
    # Pixel dimensions of an image; NULL for a PDF (migration 0010).
    Column("width", Integer, nullable=True),
    Column("height", Integer, nullable=True),
    Column("sha256", CHAR(64), nullable=False),
    Column("content_type", String(32), nullable=False, server_default=text("'image/jpeg'")),
    PrimaryKeyConstraint("account_id", "kind", name="pk_identity_documents"),
    CheckConstraint(f"kind IN ({_DOCUMENT_KINDS})", name="ck_identity_documents_kind"),
    CheckConstraint(_DOCUMENT_SHAPE, name="ck_identity_documents_shape"),
)

# Fernet ciphertext of ID images when `KYC_STORAGE=postgres` (migration 0008). The application
# encrypts before writing, so no plaintext image ever reaches this table.
_UUID_PATTERN = "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"
document_blobs = Table(
    "document_blobs",
    metadata,
    Column("storage_key", Text, primary_key=True),
    Column("ciphertext", LargeBinary, nullable=False),
    Column("stored_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
    CheckConstraint(
        f"storage_key ~ '^{_UUID_PATTERN}/{_UUID_PATTERN}$'", name="ck_document_blobs_storage_key"
    ),
    CheckConstraint("octet_length(ciphertext) > 0", name="ck_document_blobs_not_empty"),
)

audit_log = Table(
    "audit_log",
    metadata,
    Column("id", BigInteger, Identity(always=True), primary_key=True),
    Column("occurred_at", DateTime(timezone=True), nullable=False),
    Column("actor_id", Text, nullable=False),
    Column("action", Text, nullable=False),
    Column("account_id", PG_UUID(as_uuid=True), nullable=False),
    Column("detail", JSONB, nullable=False),
    Index("ix_audit_log_account", "account_id", "id"),
)

payment_methods = Table(
    "payment_methods",
    metadata,
    Column("id", PG_UUID(as_uuid=True), primary_key=True),
    Column("account_id", PG_UUID(as_uuid=True), ForeignKey(accounts.c.id), nullable=False),
    Column("msisdn", Text, nullable=False),
    Column("network", Text, nullable=False),
    Column("label", Text, nullable=True),
    Column("created_at", DateTime(timezone=True), nullable=False),
    CheckConstraint(r"msisdn ~ '^\+256[0-9]{9}$'", name="ck_payment_methods_msisdn"),
    CheckConstraint("network IN ('MTN', 'AIRTEL')", name="ck_payment_methods_network"),
    CheckConstraint(
        "label IS NULL OR char_length(label) BETWEEN 1 AND 40", name="ck_payment_methods_label"
    ),
    UniqueConstraint("account_id", "msisdn", name="uq_payment_methods_account_msisdn"),
    Index("ix_payment_methods_account", "account_id", "created_at"),
)

# The borrower's chosen profile photo (migration 0023, ADR 0021). The image is a Fernet-encrypted
# blob in the document store under `storage_key`.
account_avatars = Table(
    "account_avatars",
    metadata,
    Column("account_id", PG_UUID(as_uuid=True), ForeignKey(accounts.c.id), primary_key=True),
    Column("storage_key", Text, nullable=False),
    Column("sha256", CHAR(64), nullable=False),
    Column("width", Integer, nullable=False),
    Column("height", Integer, nullable=False),
    Column("size_bytes", Integer, nullable=False),
    Column("version", Integer, nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    CheckConstraint(
        f"storage_key ~ '^{_UUID_PATTERN}/{_UUID_PATTERN}$'", name="ck_account_avatars_storage_key"
    ),
    CheckConstraint(
        "width > 0 AND height > 0 AND size_bytes > 0 AND version > 0",
        name="ck_account_avatars_positive",
    ),
)

idempotency_keys = Table(
    "idempotency_keys",
    metadata,
    Column("scope", Text, nullable=False),
    Column("key", Text, nullable=False),
    Column("fingerprint", Text, nullable=False),
    Column("resource_id", Text, nullable=False),
    Column("response", Text, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
    PrimaryKeyConstraint("scope", "key", name="pk_identity_idempotency_keys"),
)

outbox = Table(
    "outbox",
    metadata,
    Column("id", BigInteger, Identity(always=True), primary_key=True),
    Column("event_id", PG_UUID(as_uuid=True), nullable=False, unique=True),
    Column("event_type", Text, nullable=False),
    # The account the event is about.
    Column("aggregate_id", Text, nullable=False),
    Column("payload", JSONB, nullable=False),
    Column("occurred_at", DateTime(timezone=True), nullable=False),
    Column("recorded_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
)


def _utc(value: datetime) -> datetime:
    return value.astimezone(UTC)


def _utc_or_none(value: datetime | None) -> datetime | None:
    return None if value is None else value.astimezone(UTC)


def _profile_json(profile: BorrowerProfile | None) -> dict[str, Any] | None:
    if profile is None:
        return None
    return {
        "nationality": profile.nationality,
        "district": profile.district,
        "address": profile.address,
        "employment_status": (
            None if profile.employment_status is None else profile.employment_status.value
        ),
        "occupation": profile.occupation,
        "employer": profile.employer,
        "income_source": None if profile.income_source is None else profile.income_source.value,
        "monthly_income": (
            None
            if profile.monthly_income is None
            else {
                "amount": str(profile.monthly_income.amount),
                "currency": profile.monthly_income.currency,
            }
        ),
        "gender": None if profile.gender is None else profile.gender.value,
        "home_latitude": profile.home_latitude,
        "home_longitude": profile.home_longitude,
    }


def _profile_from(data: Mapping[str, Any] | None) -> BorrowerProfile | None:
    if data is None:
        return None
    income = data["monthly_income"]
    return BorrowerProfile(
        nationality=data["nationality"],
        district=data["district"],
        address=data["address"],
        employment_status=(
            None
            if data["employment_status"] is None
            else EmploymentStatus(data["employment_status"])
        ),
        occupation=data["occupation"],
        employer=data["employer"],
        income_source=None
        if data["income_source"] is None
        else IncomeSource(data["income_source"]),
        monthly_income=None
        if income is None
        else Money(Decimal(income["amount"]), income["currency"]),
        gender=None if data.get("gender") is None else Gender(data["gender"]),
        home_latitude=data.get("home_latitude"),
        home_longitude=data.get("home_longitude"),
    )


def _onboarding_json(onboarding: Onboarding | None) -> dict[str, Any] | None:
    if onboarding is None:
        return None
    return {
        "profile": _profile_json(onboarding.profile),
        "full_name": onboarding.full_name,
        "mobile_money_number": onboarding.mobile_money_number,
        "completed_at": onboarding.completed_at.isoformat(),
        "consents": [
            {
                "kind": c.kind,
                "granted": c.granted,
                "recorded_at": c.recorded_at.isoformat(),
                "notice_version": c.notice_version,
            }
            for c in onboarding.consents
        ],
    }


def _onboarding_from(data: Mapping[str, Any] | None) -> Onboarding | None:
    if data is None:
        return None
    return Onboarding(
        full_name=data["full_name"],
        mobile_money_number=data["mobile_money_number"],
        completed_at=datetime.fromisoformat(data["completed_at"]),
        consents=tuple(
            Consent(
                kind=c["kind"],
                granted=c["granted"],
                recorded_at=datetime.fromisoformat(c["recorded_at"]),
                notice_version=c["notice_version"],
            )
            for c in data["consents"]
        ),
        # Absent in onboardings recorded before migration 0010.
        profile=_profile_from(data.get("profile")),
    )


def _account_from(row: Row[Any]) -> Account:
    m = row._mapping
    return Account(
        id=m["id"],
        email=m["email"],
        email_verified=m["email_verified"],
        roles=frozenset(m["roles"]),
        created_at=_utc(m["created_at"]),
        password_hash=m["password_hash"],
        password_failures=m["password_failures"],
        password_locked_until=_utc_or_none(m["password_locked_until"]),
        google_subject=m["google_subject"],
        phone_verified_number=m["phone_verified_number"],
        phone_verified_at=_utc_or_none(m["phone_verified_at"]),
        display_name=m["display_name"],
        onboarding=_onboarding_from(m["onboarding"]),
        version=m["version"],
        active=m["active"],
        invited_at=_utc_or_none(m["invited_at"]),
        activated_at=_utc_or_none(m["activated_at"]),
        last_sign_in_at=_utc_or_none(m["last_sign_in_at"]),
        login_phone=m["login_phone"],
        invite_code=m["invite_code"],
        referral_code=m["referral_code"],
        pin_hash=m["pin_hash"],
        pin_failed_attempts=m["pin_failed_attempts"],
        pin_locked_until=_utc_or_none(m["pin_locked_until"]),
        marketing_opt_in=m["marketing_opt_in"],
        credit_profile=m["credit_profile"],
        email_code=(
            None
            if m["email_code_digest"] is None
            else EmailCode(
                code_digest=m["email_code_digest"],
                issued_at=_utc(m["email_code_issued_at"]),
                expires_at=_utc(m["email_code_expires_at"]),
                attempts=m["email_code_attempts"],
                purpose=CodePurpose(m["email_code_purpose"]),
            )
        ),
    )


def _account_values(account: Account) -> dict[str, Any]:
    code = account.email_code
    return {
        "email": account.email,
        "email_verified": account.email_verified,
        "roles": sorted(account.roles),
        "password_hash": account.password_hash,
        "password_failures": account.password_failures,
        "password_locked_until": account.password_locked_until,
        "google_subject": account.google_subject,
        "phone_verified_number": account.phone_verified_number,
        "phone_verified_at": account.phone_verified_at,
        "display_name": account.display_name,
        "onboarding": _onboarding_json(account.onboarding),
        "active": account.active,
        "invited_at": account.invited_at,
        "activated_at": account.activated_at,
        "last_sign_in_at": account.last_sign_in_at,
        "login_phone": account.login_phone,
        "invite_code": account.invite_code,
        "referral_code": account.referral_code,
        "pin_hash": account.pin_hash,
        "pin_failed_attempts": account.pin_failed_attempts,
        "pin_locked_until": account.pin_locked_until,
        "marketing_opt_in": account.marketing_opt_in,
        "credit_profile": account.credit_profile,
        "email_code_digest": None if code is None else code.code_digest,
        "email_code_issued_at": None if code is None else code.issued_at,
        "email_code_expires_at": None if code is None else code.expires_at,
        "email_code_attempts": None if code is None else code.attempts,
        "email_code_purpose": None if code is None else code.purpose.value,
    }


class PostgresIdentityStore:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def unit_of_work(self) -> PostgresIdentityUnitOfWork:
        return PostgresIdentityUnitOfWork(self.engine)

    def outbox_feed(self) -> PostgresOutboxFeed:
        """Read-only access to committed identity events, for other contexts (ADR 0012)."""
        return PostgresOutboxFeed(self.engine, outbox, "id")


class _Repo:
    def __init__(self, uow: PostgresIdentityUnitOfWork) -> None:
        self._uow = uow

    def _run(self, statement: Any, parameters: Any = None) -> Any:
        try:
            return self._uow.connection.execute(statement, parameters)
        except IntegrityError as error:
            if getattr(error.orig, "sqlstate", None) == UNIQUE_VIOLATION:
                diag = getattr(error.orig, "diag", None)
                if getattr(diag, "constraint_name", None) in NIN_INDEXES:
                    raise NinInUse(NIN_IN_USE_DETAIL, field="nin") from error
                raise Conflict("conflicting identity write") from error
            raise


class _Accounts(_Repo):
    def _one(self, *where: Any) -> Account | None:
        row = self._run(select(accounts).where(*where)).one_or_none()
        return None if row is None else _account_from(row)

    def get(self, account_id: UUID) -> Account | None:
        return self._one(accounts.c.id == account_id)

    def get_by_email(self, email: str) -> Account | None:
        return self._one(accounts.c.email == email)

    def get_by_google_subject(self, subject: str) -> Account | None:
        return self._one(accounts.c.google_subject == subject)

    def get_by_login_phone(self, phone: str) -> Account | None:
        row = self._run(
            select(accounts).where(accounts.c.login_phone == phone).with_for_update()
        ).one_or_none()
        return None if row is None else _account_from(row)

    def get_by_invite_code(self, invite_code: str) -> Account | None:
        return self._one(accounts.c.invite_code == invite_code)

    def add(self, account: Account) -> None:
        self._run(
            insert(accounts).values(
                id=account.id,
                created_at=account.created_at,
                version=account.version + 1,
                **_account_values(account),
            )
        )
        account.version += 1

    def update(self, account: Account) -> None:
        result = self._run(
            update(accounts)
            .where(accounts.c.id == account.id, accounts.c.version == account.version)
            .values(version=account.version + 1, **_account_values(account))
        )
        if result.rowcount != 1:
            raise Conflict(f"account {account.id} was modified concurrently")
        account.version += 1

    def record_sign_in(self, account_id: UUID, at: datetime) -> None:
        self._run(update(accounts).where(accounts.c.id == account_id).values(last_sign_in_at=at))

    def list_referred(self, codes: Collection[str], limit: int) -> list[Account]:
        if not codes:
            return []
        a = accounts.c
        query = (
            select(accounts)
            .where(a.referral_code.in_(sorted(codes)))
            .order_by(a.created_at.desc(), a.id.desc())
            .limit(limit)
        )
        return [_account_from(row) for row in self._run(query).all()]

    def list_staff(self, after: StaffPosition | None, limit: int) -> list[Account]:
        a = accounts.c
        staff_roles = sorted(STAFF_ROLES)
        query = select(accounts).where(a.roles.overlap(staff_roles))
        if after is not None:
            query = query.where(
                tuple_(a.created_at, a.id) > tuple_(after.created_at, after.account_id)
            )
        query = query.order_by(a.created_at, a.id).limit(limit)
        return [_account_from(row) for row in self._run(query).all()]

    def search_borrowers(
        self, query: str | None, before: CustomerPosition | None, limit: int
    ) -> list[Account]:
        a = accounts.c
        statement = select(accounts).where(a.roles.contains([BORROWER_ROLE]))
        if before is not None:
            statement = statement.where(
                tuple_(a.created_at, a.id) < tuple_(before.created_at, before.account_id)
            )
        wanted = CustomerQuery.parse(query)
        if wanted is not None:
            statement = statement.where(or_(*_customer_match(wanted)))
        statement = statement.order_by(a.created_at.desc(), a.id.desc()).limit(limit)
        return [_account_from(row) for row in self._run(statement).all()]


def _like(value: str) -> str:
    escaped = value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def _customer_match(wanted: CustomerQuery) -> list[Any]:
    a = accounts.c
    full_name = a.onboarding["full_name"].astext
    conditions: list[Any] = [
        a.display_name.ilike(_like(wanted.text), escape="\\"),
        full_name.ilike(_like(wanted.text), escape="\\"),
        a.email.ilike(_like(wanted.text), escape="\\"),
    ]
    if wanted.phone_digits:
        pattern = _like(wanted.phone_digits)
        conditions += [
            a.login_phone.like(pattern, escape="\\"),
            a.phone_verified_number.like(pattern, escape="\\"),
            a.onboarding["mobile_money_number"].astext.like(pattern, escape="\\"),
        ]
    if wanted.nin_suffix:
        v = identity_verifications.c
        conditions.append(
            exists().where(v.account_id == a.id, func.upper(v.nin).endswith(wanted.nin_suffix))
        )
    return conditions


class _Tokens(_Repo):
    def add(self, token: VerificationToken) -> None:
        self._run(
            insert(verification_tokens).values(
                token_hash=token.token_hash,
                account_id=token.account_id,
                created_at=token.created_at,
                expires_at=token.expires_at,
                used_at=token.used_at,
                purpose=token.purpose.value,
            )
        )

    def get(self, token_hash: str) -> VerificationToken | None:
        row = self._run(
            select(verification_tokens).where(verification_tokens.c.token_hash == token_hash)
        ).one_or_none()
        if row is None:
            return None
        m = row._mapping
        return VerificationToken(
            token_hash=m["token_hash"],
            account_id=m["account_id"],
            created_at=_utc(m["created_at"]),
            expires_at=_utc(m["expires_at"]),
            used_at=None if m["used_at"] is None else _utc(m["used_at"]),
            purpose=TokenPurpose(m["purpose"]),
        )

    def mark_used(self, token_hash: str, at: datetime) -> bool:
        t = verification_tokens.c
        result = self._run(
            update(verification_tokens)
            .where(t.token_hash == token_hash, t.used_at.is_(None))
            .values(used_at=at)
        )
        return bool(result.rowcount == 1)

    def revoke_unused(self, account_id: UUID, at: datetime) -> None:
        t = verification_tokens.c
        self._run(
            update(verification_tokens)
            .where(t.account_id == account_id, t.used_at.is_(None))
            .values(used_at=at)
        )


class _Sessions(_Repo):
    def add(self, session: Session) -> None:
        self._run(
            insert(sessions).values(
                token_hash=session.token_hash,
                account_id=session.account_id,
                created_at=session.created_at,
                expires_at=session.expires_at,
                revoked_at=session.revoked_at,
                last_seen_at=session.last_seen_at,
            )
        )

    def get(self, token_hash: str) -> Session | None:
        row = self._run(select(sessions).where(sessions.c.token_hash == token_hash)).one_or_none()
        if row is None:
            return None
        m = row._mapping
        return Session(
            token_hash=m["token_hash"],
            account_id=m["account_id"],
            created_at=_utc(m["created_at"]),
            expires_at=_utc(m["expires_at"]),
            revoked_at=None if m["revoked_at"] is None else _utc(m["revoked_at"]),
            last_seen_at=None if m["last_seen_at"] is None else _utc(m["last_seen_at"]),
        )

    def update(self, session: Session) -> None:
        s = sessions.c
        self._run(
            update(sessions)
            .where(s.token_hash == session.token_hash)
            .values(
                expires_at=session.expires_at,
                last_seen_at=session.last_seen_at,
                # A stored revocation is never undone by a concurrent slide.
                revoked_at=func.coalesce(s.revoked_at, session.revoked_at),
            )
        )

    def revoke_all(self, account_id: UUID, at: datetime) -> int:
        s = sessions.c
        result = self._run(
            update(sessions)
            .where(s.account_id == account_id, s.revoked_at.is_(None))
            .values(revoked_at=at)
        )
        return int(result.rowcount)


class _EmailLog(_Repo):
    def count_since(self, email: str, since: datetime) -> int:
        e = email_log.c
        query = (
            select(func.count()).select_from(email_log).where(e.email == email, e.sent_at > since)
        )
        return int(self._run(query).scalar_one())

    def add(self, email: str, at: datetime) -> None:
        self._run(insert(email_log).values(email=email, sent_at=at))


def _verification_values(v: IdentityVerification) -> dict[str, Any]:
    details, review = v.details, v.review
    return {
        "status": v.status.value,
        "nin": None if details is None else details.nin,
        "card_number": None if details is None else details.card_number,
        "date_of_birth": None if details is None else details.date_of_birth,
        "submitted_at": v.submitted_at,
        "review_outcome": None if review is None else review.outcome.value,
        "review_reason_code": None if review is None else review.reason_code,
        "review_note": None if review is None else review.note,
        "reviewed_by": None if review is None else review.decided_by,
        "reviewed_at": None if review is None else review.decided_at,
    }


def _document_from(row: Row[Any]) -> IdentityDocument:
    m = row._mapping
    return IdentityDocument(
        kind=DocumentKind(m["kind"]),
        storage_key=m["storage_key"],
        uploaded_at=_utc(m["uploaded_at"]),
        size_bytes=m["size_bytes"],
        width=m["width"],
        height=m["height"],
        sha256=m["sha256"],
        content_type=ContentType(m["content_type"]),
    )


class _Verifications(_Repo):
    def _build(self, row: Row[Any]) -> IdentityVerification:
        m = row._mapping
        details = None
        if m["nin"] is not None:
            details = IdentityDetails(m["nin"], m["card_number"], m["date_of_birth"])
        review = None
        if m["review_outcome"] is not None:
            review = Review(
                outcome=ReviewOutcome(m["review_outcome"]),
                reason_code=m["review_reason_code"],
                note=m["review_note"],
                decided_by=m["reviewed_by"],
                decided_at=_utc(m["reviewed_at"]),
            )
        d = identity_documents.c
        documents = [
            _document_from(r)
            for r in self._run(select(identity_documents).where(d.account_id == m["account_id"]))
        ]
        return IdentityVerification(
            account_id=m["account_id"],
            status=IdentityStatus(m["status"]),
            details=details,
            documents={doc.kind: doc for doc in documents},
            submitted_at=None if m["submitted_at"] is None else _utc(m["submitted_at"]),
            review=review,
            version=m["version"],
        )

    def get(self, account_id: UUID) -> IdentityVerification | None:
        v = identity_verifications.c
        row = self._run(
            select(identity_verifications).where(v.account_id == account_id)
        ).one_or_none()
        return None if row is None else self._build(row)

    def _write_documents(self, verification: IdentityVerification) -> None:
        d = identity_documents.c
        self._run(delete(identity_documents).where(d.account_id == verification.account_id))
        if verification.documents:
            self._run(
                insert(identity_documents),
                [
                    {
                        "account_id": verification.account_id,
                        "kind": doc.kind.value,
                        "storage_key": doc.storage_key,
                        "uploaded_at": doc.uploaded_at,
                        "size_bytes": doc.size_bytes,
                        "width": doc.width,
                        "height": doc.height,
                        "sha256": doc.sha256,
                        "content_type": doc.content_type.value,
                    }
                    for doc in verification.documents.values()
                ],
            )

    def add(self, verification: IdentityVerification) -> None:
        self._run(
            insert(identity_verifications).values(
                account_id=verification.account_id,
                version=verification.version + 1,
                **_verification_values(verification),
            )
        )
        self._write_documents(verification)
        verification.version += 1

    def update(self, verification: IdentityVerification) -> None:
        v = identity_verifications.c
        result = self._run(
            update(identity_verifications)
            .where(v.account_id == verification.account_id, v.version == verification.version)
            .values(version=verification.version + 1, **_verification_values(verification))
        )
        if result.rowcount != 1:
            raise Conflict(f"identity of {verification.account_id} was modified concurrently")
        self._write_documents(verification)
        verification.version += 1

    def list_submitted(
        self, statuses: Sequence[IdentityStatus], after: ReviewPosition | None, limit: int
    ) -> list[IdentityVerification]:
        v = identity_verifications.c
        query = select(identity_verifications).where(
            v.submitted_at.is_not(None), v.status.in_([s.value for s in statuses])
        )
        if after is not None:
            query = query.where(
                tuple_(v.submitted_at, v.account_id) > tuple_(after.submitted_at, after.account_id)
            )
        query = query.order_by(v.submitted_at, v.account_id).limit(limit)
        return [self._build(row) for row in self._run(query).all()]

    def holder_of(self, nin: str, card_number: str, *, excluding: UUID) -> UUID | None:
        v = identity_verifications.c
        row = self._run(
            select(v.account_id)
            .where(
                v.account_id != excluding,
                v.status.in_([IdentityStatus.PENDING.value, IdentityStatus.VERIFIED.value]),
                or_(func.upper(v.nin) == nin.upper(), v.card_number == card_number),
            )
            .limit(1)
        ).one_or_none()
        return None if row is None else UUID(str(row.account_id))

    def statuses(self, account_ids: Collection[UUID]) -> dict[UUID, IdentityStatus]:
        if not account_ids:
            return {}
        v = identity_verifications.c
        rows = self._run(
            select(v.account_id, v.status).where(v.account_id.in_(sorted(account_ids)))
        ).all()
        return {r.account_id: IdentityStatus(r.status) for r in rows}


class _Audit(_Repo):
    def append(self, entry: AuditEntry) -> None:
        self._run(
            insert(audit_log).values(
                occurred_at=entry.occurred_at,
                actor_id=entry.actor_id,
                action=entry.action,
                account_id=entry.account_id,
                detail=dict(entry.detail),
            )
        )

    def for_account(self, account_id: UUID) -> list[AuditEntry]:
        a = audit_log.c
        rows = self._run(select(audit_log).where(a.account_id == account_id).order_by(a.id))
        return [_audit_entry(r) for r in rows]

    def page(self, account_id: UUID | None, before: int | None, limit: int) -> list[AuditRecord]:
        a = audit_log.c
        query = select(audit_log)
        if account_id is not None:
            query = query.where(a.account_id == account_id)
        if before is not None:
            query = query.where(a.id < before)
        rows = self._run(query.order_by(a.id.desc()).limit(limit))
        return [AuditRecord(r.id, _audit_entry(r)) for r in rows]

    def latest_by_action(self, action: str) -> list[AuditRecord]:
        a = audit_log.c
        newest = (
            select(func.max(a.id))
            .where(a.action == action)
            .group_by(a.account_id)
            .scalar_subquery()
        )
        rows = self._run(select(audit_log).where(a.id.in_(newest)).order_by(a.id.desc()))
        return [AuditRecord(r.id, _audit_entry(r)) for r in rows]


def _audit_entry(r: Row[Any]) -> AuditEntry:
    return AuditEntry(
        occurred_at=_utc(r.occurred_at),
        actor_id=r.actor_id,
        action=r.action,
        account_id=r.account_id,
        detail=dict(r.detail),
    )


class _PaymentMethods(_Repo):
    def for_account(self, account_id: UUID) -> list[PaymentMethod]:
        # Lock the account row so concurrent adds for one borrower are counted in turn.
        self._run(select(accounts.c.id).where(accounts.c.id == account_id).with_for_update())
        p = payment_methods.c
        rows = self._run(
            select(payment_methods).where(p.account_id == account_id).order_by(p.created_at, p.id)
        )
        return [
            PaymentMethod(
                id=r.id,
                account_id=r.account_id,
                msisdn=r.msisdn,
                network=MobileNetwork(r.network),
                label=r.label,
                created_at=_utc(r.created_at),
            )
            for r in rows
        ]

    def add(self, method: PaymentMethod) -> None:
        self._run(
            insert(payment_methods).values(
                id=method.id,
                account_id=method.account_id,
                msisdn=method.msisdn,
                network=method.network.value,
                label=method.label,
                created_at=method.created_at,
            )
        )

    def remove(self, account_id: UUID, method_id: UUID) -> bool:
        p = payment_methods.c
        result = self._run(
            delete(payment_methods).where(p.id == method_id, p.account_id == account_id)
        )
        return bool(result.rowcount == 1)


def _avatar_from(row: Row[Any]) -> Avatar:
    return Avatar(
        account_id=row.account_id,
        storage_key=row.storage_key,
        sha256=row.sha256,
        width=row.width,
        height=row.height,
        size_bytes=row.size_bytes,
        version=row.version,
        updated_at=_utc(row.updated_at),
    )


class _Avatars(_Repo):
    def get(self, account_id: UUID) -> Avatar | None:
        row = self._run(
            select(account_avatars).where(account_avatars.c.account_id == account_id)
        ).one_or_none()
        return None if row is None else _avatar_from(row)

    def save(self, avatar: Avatar) -> None:
        values = {
            "storage_key": avatar.storage_key,
            "sha256": avatar.sha256,
            "width": avatar.width,
            "height": avatar.height,
            "size_bytes": avatar.size_bytes,
            "version": avatar.version,
            "updated_at": avatar.updated_at,
        }
        if avatar.version == 1:
            # A concurrent first upload makes this a unique violation, i.e. `Conflict`.
            self._run(insert(account_avatars).values(account_id=avatar.account_id, **values))
            return
        a = account_avatars.c
        result = self._run(
            update(account_avatars)
            .where(a.account_id == avatar.account_id, a.version == avatar.version - 1)
            .values(**values)
        )
        if result.rowcount != 1:
            raise Conflict("the profile photo changed since it was read")

    def remove(self, account_id: UUID) -> Avatar | None:
        a = account_avatars.c
        row = self._run(
            delete(account_avatars).where(a.account_id == account_id).returning(account_avatars)
        ).one_or_none()
        return None if row is None else _avatar_from(row)


class _Idempotency(_Repo):
    def get(self, scope: str, key: str) -> IdempotencyRecord | None:
        i = idempotency_keys.c
        row = self._run(
            select(idempotency_keys).where(i.scope == scope, i.key == key)
        ).one_or_none()
        if row is None:
            return None
        return IdempotencyRecord(row.fingerprint, row.resource_id, row.response)

    def put(self, scope: str, key: str, record: IdempotencyRecord) -> None:
        self._run(
            insert(idempotency_keys).values(
                scope=scope,
                key=key,
                fingerprint=record.fingerprint,
                resource_id=record.resource_id,
                response=record.response,
            )
        )


class _Outbox(_Repo):
    def append(self, events: Sequence[DomainEvent]) -> None:
        if not events:
            return
        self._run(
            insert(outbox),
            [
                {
                    "event_id": uuid4(),
                    "event_type": e.event_type,
                    "aggregate_id": str(
                        getattr(e, "account_id", None) or getattr(e, "referrer_id", "")
                    ),
                    "payload": event_payload(e),
                    "occurred_at": e.occurred_at,
                }
                for e in events
            ],
        )


class PostgresIdentityUnitOfWork:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine
        self._connection: Connection | None = None
        self._accounts = _Accounts(self)
        self._tokens = _Tokens(self)
        self._sessions = _Sessions(self)
        self._email_log = _EmailLog(self)
        self._verifications = _Verifications(self)
        self._audit = _Audit(self)
        self._payment_methods = _PaymentMethods(self)
        self._avatars = _Avatars(self)
        self._idempotency = _Idempotency(self)
        self._outbox = _Outbox(self)

    @property
    def outbox(self) -> _Outbox:
        return self._outbox

    @property
    def verifications(self) -> _Verifications:
        return self._verifications

    @property
    def audit(self) -> _Audit:
        return self._audit

    @property
    def payment_methods(self) -> _PaymentMethods:
        return self._payment_methods

    @property
    def avatars(self) -> _Avatars:
        return self._avatars

    @property
    def idempotency(self) -> _Idempotency:
        return self._idempotency

    @property
    def connection(self) -> Connection:
        if self._connection is None:
            raise RuntimeError("unit of work used outside its `with` block")
        return self._connection

    @property
    def accounts(self) -> _Accounts:
        return self._accounts

    @property
    def tokens(self) -> _Tokens:
        return self._tokens

    @property
    def sessions(self) -> _Sessions:
        return self._sessions

    @property
    def email_log(self) -> _EmailLog:
        return self._email_log

    def __enter__(self) -> Self:
        self._connection = self._engine.connect()
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None:
        connection, self._connection = self._connection, None
        if connection is not None:
            try:
                connection.rollback()
            finally:
                connection.close()

    def commit(self) -> None:
        self.connection.commit()
