"""PostgreSQL adapters for the origination context (SQLAlchemy Core, psycopg 3).

Same guarantees as the in-memory adapter (ADR 0003):

- One database transaction per unit of work. Application rows, outbox rows and idempotency
  records are written together in `commit()`; leaving the unit of work without committing
  rolls everything back.
- Writes are staged in memory and flushed at commit, so no row locks are held while domain
  logic runs. Stale writes are rejected by optimistic concurrency
  (`UPDATE ... WHERE id = :id AND version = :expected`), not by `SELECT ... FOR UPDATE`.
- Duplicate application ids and duplicate idempotency keys surface as `Conflict`.

The domain model stays free of SQLAlchemy: rows are mapped explicitly to `LoanApplication`
through its reconstitution constructor. The schema is owned by the Alembic migrations in
`backend/migrations/`; the table definitions below must match them.
"""

from __future__ import annotations

import dataclasses
from collections.abc import Mapping, Sequence
from datetime import UTC, date, datetime
from decimal import Decimal
from enum import Enum
from types import TracebackType
from typing import Any, Self
from uuid import UUID, uuid4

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
    Numeric,
    PrimaryKeyConstraint,
    Row,
    String,
    Table,
    Text,
    create_engine,
    func,
    insert,
    select,
    text,
    update,
)
from sqlalchemy.dialects.postgresql import CHAR, JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError

from lending.origination.domain.loan_application import (
    ApplicationStatus,
    Decision,
    DecisionOutcome,
    LoanApplication,
)
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord
from lending.shared.domain.model import DomainEvent
from lending.shared.domain.money import Money

SCHEMA = "origination"
UNIQUE_VIOLATION = "23505"

metadata = MetaData(schema=SCHEMA)

_STATUSES = ", ".join(f"'{s.value}'" for s in ApplicationStatus)
_OUTCOMES = ", ".join(f"'{o.value}'" for o in DecisionOutcome)
# A submitted application has no decision; a decided one has a complete decision.
DECISION_IFF_DECIDED = (
    "(status = 'submitted' AND decision_outcome IS NULL AND decision_actor_id IS NULL"
    " AND decision_reason IS NULL AND decided_at IS NULL)"
    " OR (status <> 'submitted' AND decision_outcome IS NOT NULL"
    " AND decision_actor_id IS NOT NULL AND decision_reason IS NOT NULL"
    " AND decided_at IS NOT NULL)"
)

loan_applications = Table(
    "loan_applications",
    metadata,
    Column("id", PG_UUID(as_uuid=True), primary_key=True),
    Column("borrower_id", Text, nullable=False),
    Column("product_id", Text, nullable=False),
    Column("product_version", Integer, nullable=False),
    Column("amount", Numeric(20, 2, asdecimal=True), nullable=False),
    Column("currency", CHAR(3), nullable=False),
    Column("term_months", Integer, nullable=False),
    Column("submitted_at", DateTime(timezone=True), nullable=False),
    Column("status", String(16), nullable=False),
    Column("decision_outcome", String(16), nullable=True),
    Column("decision_actor_id", Text, nullable=True),
    Column("decision_reason", Text, nullable=True),
    Column("decided_at", DateTime(timezone=True), nullable=True),
    Column("version", Integer, nullable=False),
    CheckConstraint("amount > 0", name="ck_loan_applications_amount_positive"),
    CheckConstraint("term_months > 0", name="ck_loan_applications_term_positive"),
    CheckConstraint("product_version > 0", name="ck_loan_applications_product_version_positive"),
    CheckConstraint("version > 0", name="ck_loan_applications_version_positive"),
    CheckConstraint(f"status IN ({_STATUSES})", name="ck_loan_applications_status"),
    CheckConstraint(
        f"decision_outcome IS NULL OR decision_outcome IN ({_OUTCOMES})",
        name="ck_loan_applications_decision_outcome",
    ),
    CheckConstraint(
        DECISION_IFF_DECIDED,
        name="ck_loan_applications_decision_iff_decided",
    ),
    CheckConstraint(
        "status = 'submitted'"
        " OR (status = 'approved' AND decision_outcome = 'approve')"
        " OR (status = 'rejected' AND decision_outcome = 'reject')",
        name="ck_loan_applications_status_matches_outcome",
    ),
)

outbox = Table(
    "outbox",
    metadata,
    Column("id", BigInteger, Identity(always=True), primary_key=True),
    Column("event_id", PG_UUID(as_uuid=True), nullable=False, unique=True),
    Column("event_type", Text, nullable=False),
    Column("aggregate_id", PG_UUID(as_uuid=True), nullable=False),
    Column("payload", JSONB, nullable=False),
    Column("occurred_at", DateTime(timezone=True), nullable=False),
    Column("recorded_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
    Column("published_at", DateTime(timezone=True), nullable=True),
    Index("ix_outbox_unpublished", "id", postgresql_where=text("published_at IS NULL")),
)

idempotency_keys = Table(
    "idempotency_keys",
    metadata,
    Column("scope", Text, nullable=False),
    Column("key", Text, nullable=False),
    Column("fingerprint", Text, nullable=False),
    Column("resource_id", Text, nullable=False),
    # The original response, JSON-serialised by the application; returned verbatim on replay.
    # Text rather than JSONB so the stored bytes are exactly what was first returned.
    Column("response", Text, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
    PrimaryKeyConstraint("scope", "key", name="pk_idempotency_keys"),
)


def create_origination_engine(url: str, **kwargs: Any) -> Engine:
    """Engine for a `postgresql+psycopg://` URL; plain `postgresql://` is upgraded to psycopg."""
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url.removeprefix("postgresql://")
    kwargs.setdefault("pool_pre_ping", True)
    return create_engine(url, **kwargs)


# --- Mapping -------------------------------------------------------------------------------


def _utc(value: datetime) -> datetime:
    return value.astimezone(UTC)


def _application_from_row(row: Row[Any]) -> LoanApplication:
    m = row._mapping
    decision: Decision | None = None
    if m["decision_outcome"] is not None:
        decision = Decision(
            outcome=DecisionOutcome(m["decision_outcome"]),
            actor_id=m["decision_actor_id"],
            reason=m["decision_reason"],
            decided_at=_utc(m["decided_at"]),
        )
    return LoanApplication(
        id=m["id"],
        borrower_id=m["borrower_id"],
        product_id=m["product_id"],
        product_version=m["product_version"],
        amount=Money(Decimal(m["amount"]), m["currency"]),
        term_months=m["term_months"],
        submitted_at=_utc(m["submitted_at"]),
        status=ApplicationStatus(m["status"]),
        decision=decision,
        version=m["version"],
    )


def _decision_columns(application: LoanApplication) -> dict[str, Any]:
    decision = application.decision
    return {
        "status": application.status.value,
        "decision_outcome": None if decision is None else decision.outcome.value,
        "decision_actor_id": None if decision is None else decision.actor_id,
        "decision_reason": None if decision is None else decision.reason,
        "decided_at": None if decision is None else decision.decided_at,
    }


def to_json(value: object) -> Any:
    """JSON-safe form of an event field. Decimals become strings so no precision is lost."""
    if value is None or isinstance(value, bool | int | str):
        return value
    if isinstance(value, Decimal):
        return f"{value:f}"
    if isinstance(value, Money):
        return {"amount": f"{value.amount:f}", "currency": value.currency}
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, Enum):
        return to_json(value.value)
    if isinstance(value, datetime):
        return _utc(value).isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        return {f.name: to_json(getattr(value, f.name)) for f in dataclasses.fields(value)}
    if isinstance(value, Mapping):
        return {str(k): to_json(v) for k, v in value.items()}
    if isinstance(value, list | tuple | frozenset | set):
        return [to_json(v) for v in value]
    if isinstance(value, float):
        raise TypeError("floats are not allowed in event payloads; use Decimal")
    raise TypeError(f"cannot serialise {type(value).__name__} to JSON")


def _outbox_row(event: DomainEvent) -> dict[str, Any]:
    aggregate_id = getattr(event, "application_id", None)
    if not isinstance(aggregate_id, UUID):
        raise TypeError(f"{event.event_type} has no application_id to use as aggregate id")
    return {
        "event_id": uuid4(),
        "event_type": event.event_type,
        "aggregate_id": aggregate_id,
        "payload": to_json(event),
        "occurred_at": event.occurred_at,
    }


# --- Unit of work --------------------------------------------------------------------------


class PostgresOriginationStore:
    """Factory for PostgreSQL units of work; pass `store.unit_of_work` as `uow_factory`."""

    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def unit_of_work(self) -> PostgresUnitOfWork:
        return PostgresUnitOfWork(self.engine)


class _UnitOfWorkClosed(RuntimeError):
    pass


class _Session:
    """The unit of work's single connection; opened on `__enter__`."""

    def __init__(self) -> None:
        self.connection: Connection | None = None

    def get(self) -> Connection:
        if self.connection is None:
            raise _UnitOfWorkClosed("unit of work used outside its `with` block")
        return self.connection


class _PostgresApplications:
    def __init__(self, session: _Session) -> None:
        self._session = session
        # application id -> (application, version it was read at; None for a new application)
        self.staged: dict[UUID, tuple[LoanApplication, int | None]] = {}

    def get(self, application_id: UUID) -> LoanApplication | None:
        if application_id in self.staged:
            return self.staged[application_id][0]
        row = (
            self._session.get()
            .execute(select(loan_applications).where(loan_applications.c.id == application_id))
            .one_or_none()
        )
        return None if row is None else _application_from_row(row)

    def add(self, application: LoanApplication) -> None:
        if application.id in self.staged:
            raise Conflict(f"application {application.id} already staged")
        self.staged[application.id] = (application, None)

    def update(self, application: LoanApplication) -> None:
        expected = self.staged.get(application.id, (application, application.version))[1]
        self.staged[application.id] = (application, expected)

    def flush(self, connection: Connection) -> None:
        for app_id, (application, expected) in self.staged.items():
            if expected is None:
                connection.execute(
                    insert(loan_applications).values(
                        id=app_id,
                        borrower_id=application.borrower_id,
                        product_id=application.product_id,
                        product_version=application.product_version,
                        amount=application.amount.amount,
                        currency=application.amount.currency,
                        term_months=application.term_months,
                        submitted_at=application.submitted_at,
                        version=application.version + 1,
                        **_decision_columns(application),
                    )
                )
                continue
            result = connection.execute(
                update(loan_applications)
                .where(loan_applications.c.id == app_id)
                .where(loan_applications.c.version == expected)
                .values(version=expected + 1, **_decision_columns(application))
            )
            if result.rowcount != 1:
                raise Conflict(f"application {app_id} was modified concurrently")


class _PostgresIdempotency:
    def __init__(self, session: _Session) -> None:
        self._session = session
        self.staged: dict[tuple[str, str], IdempotencyRecord] = {}

    def get(self, scope: str, key: str) -> IdempotencyRecord | None:
        if (scope, key) in self.staged:
            return self.staged[(scope, key)]
        row = (
            self._session.get()
            .execute(
                select(
                    idempotency_keys.c.fingerprint,
                    idempotency_keys.c.resource_id,
                    idempotency_keys.c.response,
                ).where(idempotency_keys.c.scope == scope, idempotency_keys.c.key == key)
            )
            .one_or_none()
        )
        if row is None:
            return None
        return IdempotencyRecord(
            fingerprint=row.fingerprint, resource_id=row.resource_id, response=row.response
        )

    def put(self, scope: str, key: str, record: IdempotencyRecord) -> None:
        self.staged[(scope, key)] = record

    def flush(self, connection: Connection) -> None:
        if not self.staged:
            return
        connection.execute(
            insert(idempotency_keys),
            [
                {
                    "scope": scope,
                    "key": key,
                    "fingerprint": record.fingerprint,
                    "resource_id": record.resource_id,
                    "response": record.response,
                }
                for (scope, key), record in self.staged.items()
            ],
        )


class _PostgresOutbox:
    def __init__(self) -> None:
        self.staged: list[DomainEvent] = []

    def append(self, events: Sequence[DomainEvent]) -> None:
        self.staged.extend(events)

    def flush(self, connection: Connection) -> None:
        if self.staged:
            connection.execute(insert(outbox), [_outbox_row(e) for e in self.staged])


class PostgresUnitOfWork:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine
        self._session = _Session()
        self._applications = _PostgresApplications(self._session)
        self._idempotency = _PostgresIdempotency(self._session)
        self._outbox = _PostgresOutbox()

    @property
    def applications(self) -> _PostgresApplications:
        return self._applications

    @property
    def idempotency(self) -> _PostgresIdempotency:
        return self._idempotency

    @property
    def outbox(self) -> _PostgresOutbox:
        return self._outbox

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
            self._applications.flush(connection)
            self._idempotency.flush(connection)
            self._outbox.flush(connection)
            connection.commit()
        except IntegrityError as error:
            connection.rollback()
            self._discard()
            if getattr(error.orig, "sqlstate", None) == UNIQUE_VIOLATION:
                raise Conflict(_unique_violation_message(error)) from error
            raise
        except BaseException:
            connection.rollback()
            self._discard()
            raise
        # Only after the database committed: mirror the stored version on the in-memory aggregates.
        for application, _ in self._applications.staged.values():
            application.version += 1
        self._discard()

    def _discard(self) -> None:
        self._applications.staged.clear()
        self._idempotency.staged.clear()
        self._outbox.staged.clear()


def _unique_violation_message(error: IntegrityError) -> str:
    diag = getattr(error.orig, "diag", None)
    table = getattr(diag, "table_name", None)
    if table == idempotency_keys.name:
        return "idempotency key was claimed by a concurrent request"
    if table == loan_applications.name:
        return "application already exists"
    return "conflicting write"
