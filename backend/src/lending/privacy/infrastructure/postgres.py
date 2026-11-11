"""PostgreSQL adapters for the privacy context (schema `privacy`, migration 0018).

Same guarantees as the in-memory adapter (ADR 0003): one transaction per unit of work, writes
flushed at commit, stale writes rejected by the request's version, and a second open request of
one kind for a borrower rejected by a partial unique index, all surfaced as `Conflict`. The audit
log is append-only. The schema is owned by the Alembic migrations; these tables must match them.
"""

from __future__ import annotations

from datetime import UTC, datetime
from types import TracebackType
from typing import Any, Self
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Column,
    DateTime,
    Engine,
    Identity,
    Index,
    Integer,
    MetaData,
    PrimaryKeyConstraint,
    Row,
    Table,
    Text,
    insert,
    select,
    text,
    update,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError

from lending.privacy.application.ports import AuditEntry
from lending.privacy.domain.data_request import DataRequest, RequestKind, RequestStatus
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord

SCHEMA = "privacy"
UNIQUE_VIOLATION = "23505"

metadata = MetaData(schema=SCHEMA)

data_requests = Table(
    "data_requests",
    metadata,
    Column("id", PG_UUID(as_uuid=True), primary_key=True),
    Column("borrower_id", Text, nullable=False),
    Column("kind", Text, nullable=False),
    Column("status", Text, nullable=False),
    Column("details", Text, nullable=True),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("due_at", DateTime(timezone=True), nullable=False),
    Column("decided_at", DateTime(timezone=True), nullable=True),
    Column("decided_by", Text, nullable=True),
    Column("note", Text, nullable=True),
    Column("version", Integer, nullable=False),
    CheckConstraint(
        "kind IN ('access', 'deletion', 'correction', 'withdraw_consent')",
        name="ck_data_requests_kind",
    ),
    CheckConstraint(
        "(status = 'received' AND decided_at IS NULL AND decided_by IS NULL AND note IS NULL)"
        " OR (status IN ('completed', 'refused') AND decided_at IS NOT NULL"
        " AND decided_by IS NOT NULL AND note IS NOT NULL)",
        name="ck_data_requests_decision",
    ),
    CheckConstraint("char_length(details) <= 1000", name="ck_data_requests_details"),
    CheckConstraint("char_length(note) <= 1000", name="ck_data_requests_note"),
    Index("ix_data_requests_borrower", "borrower_id", "created_at"),
    Index("ix_data_requests_status_due", "status", "due_at"),
    # One open request per borrower and kind.
    Index(
        "ux_data_requests_open",
        "borrower_id",
        "kind",
        unique=True,
        postgresql_where=text("status = 'received'"),
    ),
)

audit_log = Table(
    "audit_log",
    metadata,
    Column("id", BigInteger, Identity(), primary_key=True),
    Column("occurred_at", DateTime(timezone=True), nullable=False),
    Column("actor_id", Text, nullable=False),
    Column("action", Text, nullable=False),
    Column("request_id", PG_UUID(as_uuid=True), nullable=False),
    Column("borrower_id", Text, nullable=False),
    Column("detail", JSONB, nullable=False),
    Index("ix_privacy_audit_log_request", "request_id", "id"),
)

idempotency_keys = Table(
    "idempotency_keys",
    metadata,
    Column("scope", Text, nullable=False),
    Column("key", Text, nullable=False),
    Column("fingerprint", Text, nullable=False),
    Column("resource_id", Text, nullable=False),
    Column("response", Text, nullable=False),
    PrimaryKeyConstraint("scope", "key"),
)


def _utc(value: datetime) -> datetime:
    return value.astimezone(UTC)


def _request_from(row: Row[Any]) -> DataRequest:
    return DataRequest(
        id=row.id,
        borrower_id=row.borrower_id,
        kind=RequestKind(row.kind),
        details=row.details,
        status=RequestStatus(row.status),
        created_at=_utc(row.created_at),
        due_at=_utc(row.due_at),
        decided_at=None if row.decided_at is None else _utc(row.decided_at),
        decided_by=row.decided_by,
        note=row.note,
        version=row.version,
    )


def _values(request: DataRequest) -> dict[str, Any]:
    return {
        "borrower_id": request.borrower_id,
        "kind": request.kind.value,
        "status": request.status.value,
        "details": request.details,
        "created_at": request.created_at,
        "due_at": request.due_at,
        "decided_at": request.decided_at,
        "decided_by": request.decided_by,
        "note": request.note,
    }


class PostgresPrivacyStore:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def unit_of_work(self) -> PostgresPrivacyUnitOfWork:
        return PostgresPrivacyUnitOfWork(self._engine)


class _Session:
    def __init__(self) -> None:
        self.connection: Connection | None = None

    def get(self) -> Connection:
        if self.connection is None:
            raise RuntimeError("unit of work is not active")
        return self.connection


class _Requests:
    def __init__(self, session: _Session) -> None:
        self._session = session
        self.staged: dict[UUID, tuple[int | None, DataRequest]] = {}

    def get(self, request_id: UUID) -> DataRequest | None:
        row = (
            self._session.get()
            .execute(select(data_requests).where(data_requests.c.id == request_id))
            .first()
        )
        return None if row is None else _request_from(row)

    def add(self, request: DataRequest) -> None:
        self.staged[request.id] = (None, request)

    def update(self, request: DataRequest) -> None:
        self.staged[request.id] = (request.version, request)

    def for_borrower(self, borrower_id: str) -> list[DataRequest]:
        c = data_requests.c
        rows = self._session.get().execute(
            select(data_requests)
            .where(c.borrower_id == borrower_id)
            .order_by(c.created_at.desc(), c.id.desc())
        )
        return [_request_from(row) for row in rows]

    def list(self, status: RequestStatus | None, limit: int) -> list[DataRequest]:
        c = data_requests.c
        query = select(data_requests).order_by(c.due_at, c.id).limit(limit)
        if status is not None:
            query = query.where(c.status == status.value)
        return [_request_from(row) for row in self._session.get().execute(query)]

    def flush(self, connection: Connection) -> None:
        for request_id, (expected, request) in self.staged.items():
            if expected is None:
                connection.execute(
                    insert(data_requests).values(id=request_id, version=1, **_values(request))
                )
                continue
            result = connection.execute(
                update(data_requests)
                .where(data_requests.c.id == request_id, data_requests.c.version == expected)
                .values(version=expected + 1, **_values(request))
            )
            if result.rowcount != 1:
                raise Conflict(f"data request {request_id} changed since it was read")


class _Audit:
    def __init__(self, session: _Session) -> None:
        self._session = session
        self.staged: list[AuditEntry] = []

    def append(self, entry: AuditEntry) -> None:
        self.staged.append(entry)

    def for_request(self, request_id: UUID) -> list[AuditEntry]:
        a = audit_log.c
        rows = self._session.get().execute(
            select(audit_log).where(a.request_id == request_id).order_by(a.id)
        )
        return [
            AuditEntry(
                _utc(row.occurred_at),
                row.actor_id,
                row.action,
                row.request_id,
                row.borrower_id,
                dict(row.detail),
            )
            for row in rows
        ]

    def flush(self, connection: Connection) -> None:
        if self.staged:
            connection.execute(
                insert(audit_log),
                [
                    {
                        "occurred_at": e.occurred_at,
                        "actor_id": e.actor_id,
                        "action": e.action,
                        "request_id": e.request_id,
                        "borrower_id": e.borrower_id,
                        "detail": dict(e.detail),
                    }
                    for e in self.staged
                ],
            )


class _Idempotency:
    def __init__(self, session: _Session) -> None:
        self._session = session
        self.staged: dict[tuple[str, str], IdempotencyRecord] = {}

    def get(self, scope: str, key: str) -> IdempotencyRecord | None:
        i = idempotency_keys.c
        row = (
            self._session.get()
            .execute(select(idempotency_keys).where(i.scope == scope, i.key == key))
            .first()
        )
        if row is None:
            return None
        return IdempotencyRecord(row.fingerprint, row.resource_id, row.response)

    def put(self, scope: str, key: str, record: IdempotencyRecord) -> None:
        self.staged[(scope, key)] = record

    def flush(self, connection: Connection) -> None:
        if self.staged:
            connection.execute(
                insert(idempotency_keys),
                [
                    {
                        "scope": scope,
                        "key": key,
                        "fingerprint": r.fingerprint,
                        "resource_id": r.resource_id,
                        "response": r.response,
                    }
                    for (scope, key), r in self.staged.items()
                ],
            )


class PostgresPrivacyUnitOfWork:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine
        self._session = _Session()
        self._requests = _Requests(self._session)
        self._audit = _Audit(self._session)
        self._idempotency = _Idempotency(self._session)

    @property
    def data_requests(self) -> _Requests:
        return self._requests

    @property
    def audit(self) -> _Audit:
        return self._audit

    @property
    def idempotency(self) -> _Idempotency:
        return self._idempotency

    def __enter__(self) -> Self:
        if self._session.connection is not None:
            raise RuntimeError("unit of work is already active")
        self._session.connection = self._engine.connect()
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None:
        connection = self._session.connection
        self._session.connection = None
        self._discard()
        if connection is not None:
            try:
                connection.rollback()
            finally:
                connection.close()

    def commit(self) -> None:
        connection = self._session.get()
        try:
            self._requests.flush(connection)
            self._audit.flush(connection)
            self._idempotency.flush(connection)
            connection.commit()
        except IntegrityError as error:
            connection.rollback()
            self._discard()
            if getattr(error.orig, "sqlstate", None) == UNIQUE_VIOLATION:
                raise Conflict("conflicting write to privacy storage") from error
            raise
        except BaseException:
            connection.rollback()
            self._discard()
            raise
        for expected, request in self._requests.staged.values():
            request.version = 1 if expected is None else expected + 1
        self._discard()

    def _discard(self) -> None:
        self._requests.staged.clear()
        self._audit.staged.clear()
        self._idempotency.staged.clear()
