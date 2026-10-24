"""PostgreSQL identity storage (schema `identity`). Tables must match migration 0003.

One transaction per unit of work: statements run on the unit of work's connection and become
visible only on `commit()`. Unique violations (email, Google subject) surface as `Conflict`;
account updates use optimistic concurrency on `version`.
"""

from __future__ import annotations

from collections.abc import Mapping
from datetime import UTC, datetime
from types import TracebackType
from typing import Any, Self
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    DateTime,
    Engine,
    ForeignKey,
    Identity,
    Index,
    Integer,
    MetaData,
    Row,
    Table,
    Text,
    func,
    insert,
    select,
    update,
)
from sqlalchemy.dialects.postgresql import ARRAY, CHAR, JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError

from lending.identity.domain.account import (
    Account,
    Consent,
    Onboarding,
    Session,
    VerificationToken,
)
from lending.shared.application.errors import Conflict

SCHEMA = "identity"
UNIQUE_VIOLATION = "23505"

metadata = MetaData(schema=SCHEMA)

accounts = Table(
    "accounts",
    metadata,
    Column("id", PG_UUID(as_uuid=True), primary_key=True),
    Column("email", Text, nullable=False, unique=True),
    Column("email_verified", Boolean, nullable=False),
    Column("roles", ARRAY(Text), nullable=False),
    Column("password_hash", Text, nullable=True),
    Column("google_subject", Text, nullable=True, unique=True),
    Column("display_name", Text, nullable=True),
    Column("onboarding", JSONB(none_as_null=True), nullable=True),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("version", Integer, nullable=False),
)

verification_tokens = Table(
    "email_verification_tokens",
    metadata,
    Column("token_hash", CHAR(64), primary_key=True),
    Column("account_id", PG_UUID(as_uuid=True), ForeignKey(accounts.c.id), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("expires_at", DateTime(timezone=True), nullable=False),
    Column("used_at", DateTime(timezone=True), nullable=True),
    Index("ix_email_verification_tokens_account", "account_id"),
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


def _utc(value: datetime) -> datetime:
    return value.astimezone(UTC)


def _onboarding_json(onboarding: Onboarding | None) -> dict[str, Any] | None:
    if onboarding is None:
        return None
    return {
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
        google_subject=m["google_subject"],
        display_name=m["display_name"],
        onboarding=_onboarding_from(m["onboarding"]),
        version=m["version"],
    )


def _account_values(account: Account) -> dict[str, Any]:
    return {
        "email": account.email,
        "email_verified": account.email_verified,
        "roles": sorted(account.roles),
        "password_hash": account.password_hash,
        "google_subject": account.google_subject,
        "display_name": account.display_name,
        "onboarding": _onboarding_json(account.onboarding),
    }


class PostgresIdentityStore:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def unit_of_work(self) -> PostgresIdentityUnitOfWork:
        return PostgresIdentityUnitOfWork(self.engine)


class _Repo:
    def __init__(self, uow: PostgresIdentityUnitOfWork) -> None:
        self._uow = uow

    def _run(self, statement: Any) -> Any:
        try:
            return self._uow.connection.execute(statement)
        except IntegrityError as error:
            if getattr(error.orig, "sqlstate", None) == UNIQUE_VIOLATION:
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


class _Tokens(_Repo):
    def add(self, token: VerificationToken) -> None:
        self._run(
            insert(verification_tokens).values(
                token_hash=token.token_hash,
                account_id=token.account_id,
                created_at=token.created_at,
                expires_at=token.expires_at,
                used_at=token.used_at,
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


class _EmailLog(_Repo):
    def count_since(self, email: str, since: datetime) -> int:
        e = email_log.c
        query = (
            select(func.count()).select_from(email_log).where(e.email == email, e.sent_at > since)
        )
        return int(self._run(query).scalar_one())

    def add(self, email: str, at: datetime) -> None:
        self._run(insert(email_log).values(email=email, sent_at=at))


class PostgresIdentityUnitOfWork:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine
        self._connection: Connection | None = None
        self._accounts = _Accounts(self)
        self._tokens = _Tokens(self)
        self._sessions = _Sessions(self)
        self._email_log = _EmailLog(self)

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
