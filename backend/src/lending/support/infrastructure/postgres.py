"""PostgreSQL adapters for the support context (schema `support`, migration 0020).

Same guarantees as the in-memory adapter (ADR 0003): one transaction per unit of work, writes
flushed at commit, stale writes rejected by the ticket's version, a taken reference rejected by a
unique index, and a borrower's fourth open ticket rejected under a per-borrower advisory lock, all
surfaced as `Conflict`. Messages are append-only rows; the outbox and the audit log are too. The
schema is owned by the Alembic migrations; these tables must match them.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Sequence
from datetime import UTC, datetime
from types import TracebackType
from typing import Any, Self
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Column,
    DateTime,
    Engine,
    ForeignKey,
    Identity,
    Index,
    Integer,
    MetaData,
    PrimaryKeyConstraint,
    Row,
    Table,
    Text,
    UniqueConstraint,
    func,
    insert,
    select,
    text,
    tuple_,
    update,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError

from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord
from lending.shared.domain.model import DomainEvent
from lending.shared.infrastructure.outbox_feed import PostgresOutboxFeed, event_payload
from lending.support.application.ports import AuditEntry, TicketPosition
from lending.support.domain.ticket import (
    MAX_ACTIVE_TICKETS,
    Author,
    Category,
    Message,
    Ticket,
    TicketStatus,
)

SCHEMA = "support"
UNIQUE_VIOLATION = "23505"

metadata = MetaData(schema=SCHEMA)

tickets = Table(
    "tickets",
    metadata,
    Column("id", PG_UUID(as_uuid=True), primary_key=True),
    Column("reference", Text, nullable=False),
    Column("borrower_id", Text, nullable=False),
    Column("category", Text, nullable=False),
    Column("subject", Text, nullable=False),
    Column("status", Text, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    Column("borrower_read_seq", Integer, nullable=False),
    Column("staff_read_seq", Integer, nullable=False),
    Column("version", Integer, nullable=False),
    UniqueConstraint("reference", name="uq_tickets_reference"),
    CheckConstraint("reference ~ '^LW-[A-Z0-9]{6}$'", name="ck_tickets_reference"),
    CheckConstraint(
        "category IN ('loan', 'repayment', 'payout', 'account', 'id_check', 'other')",
        name="ck_tickets_category",
    ),
    CheckConstraint("status IN ('open', 'answered', 'closed')", name="ck_tickets_status"),
    CheckConstraint("char_length(subject) BETWEEN 3 AND 80", name="ck_tickets_subject"),
    Index("ix_tickets_borrower", "borrower_id", "updated_at"),
    Index("ix_tickets_activity", "updated_at", "id"),
    Index("ix_tickets_status_activity", "status", "updated_at", "id"),
)

messages = Table(
    "messages",
    metadata,
    Column("ticket_id", PG_UUID(as_uuid=True), ForeignKey(f"{SCHEMA}.tickets.id"), nullable=False),
    Column("seq", Integer, nullable=False),
    Column("id", PG_UUID(as_uuid=True), nullable=False),
    Column("author", Text, nullable=False),
    Column("author_id", Text, nullable=True),
    Column("author_name", Text, nullable=True),
    Column("body", Text, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    PrimaryKeyConstraint("ticket_id", "seq", name="pk_support_messages"),
    UniqueConstraint("id", name="uq_support_messages_id"),
    CheckConstraint("author IN ('borrower', 'staff', 'system')", name="ck_messages_author"),
    CheckConstraint("char_length(body) BETWEEN 1 AND 2000", name="ck_messages_body"),
)

outbox = Table(
    "outbox",
    metadata,
    Column("id", BigInteger, Identity(always=True), primary_key=True),
    Column("event_id", PG_UUID(as_uuid=True), nullable=False, unique=True),
    Column("event_type", Text, nullable=False),
    # The ticket the event is about.
    Column("aggregate_id", Text, nullable=False),
    Column("payload", JSONB, nullable=False),
    Column("occurred_at", DateTime(timezone=True), nullable=False),
    Column("recorded_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
)

audit_log = Table(
    "audit_log",
    metadata,
    Column("id", BigInteger, Identity(), primary_key=True),
    Column("occurred_at", DateTime(timezone=True), nullable=False),
    Column("actor_id", Text, nullable=False),
    Column("action", Text, nullable=False),
    Column("ticket_id", PG_UUID(as_uuid=True), nullable=False),
    Column("borrower_id", Text, nullable=False),
    Column("detail", JSONB, nullable=False),
    Index("ix_support_audit_log_ticket", "ticket_id", "id"),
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


def _message_from(row: Row[Any]) -> Message:
    return Message(
        id=row.id,
        seq=row.seq,
        author=Author(row.author),
        author_id=row.author_id,
        author_name=row.author_name,
        body=row.body,
        created_at=_utc(row.created_at),
    )


def _ticket_from(row: Row[Any], thread: list[Message]) -> Ticket:
    return Ticket(
        id=row.id,
        reference=row.reference,
        borrower_id=row.borrower_id,
        category=Category(row.category),
        subject=row.subject,
        status=TicketStatus(row.status),
        created_at=_utc(row.created_at),
        updated_at=_utc(row.updated_at),
        messages=thread,
        borrower_read_seq=row.borrower_read_seq,
        staff_read_seq=row.staff_read_seq,
        version=row.version,
    )


def _values(ticket: Ticket) -> dict[str, Any]:
    return {
        "reference": ticket.reference,
        "borrower_id": ticket.borrower_id,
        "category": ticket.category.value,
        "subject": ticket.subject,
        "status": ticket.status.value,
        "created_at": ticket.created_at,
        "updated_at": ticket.updated_at,
        "borrower_read_seq": ticket.borrower_read_seq,
        "staff_read_seq": ticket.staff_read_seq,
    }


def _message_values(ticket_id: UUID, message: Message) -> dict[str, Any]:
    return {
        "ticket_id": ticket_id,
        "seq": message.seq,
        "id": message.id,
        "author": message.author.value,
        "author_id": message.author_id,
        "author_name": message.author_name,
        "body": message.body,
        "created_at": message.created_at,
    }


class PostgresSupportStore:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def unit_of_work(self) -> PostgresSupportUnitOfWork:
        return PostgresSupportUnitOfWork(self._engine)

    def outbox_feed(self) -> PostgresOutboxFeed:
        """Read-only view of `support.outbox`, for the notifications relay (ADR 0012)."""
        return PostgresOutboxFeed(self._engine, outbox, "id")


class _Session:
    def __init__(self) -> None:
        self.connection: Connection | None = None

    def get(self) -> Connection:
        if self.connection is None:
            raise RuntimeError("unit of work is not active")
        return self.connection


class _Tickets:
    def __init__(self, session: _Session) -> None:
        self._session = session
        self.staged: dict[UUID, tuple[int | None, Ticket]] = {}

    def _with_threads(self, rows: Sequence[Row[Any]]) -> list[Ticket]:
        if not rows:
            return []
        m = messages.c
        threads: dict[UUID, list[Message]] = defaultdict(list)
        found = self._session.get().execute(
            select(messages)
            .where(m.ticket_id.in_([row.id for row in rows]))
            .order_by(m.ticket_id, m.seq)
        )
        for message in found:
            threads[message.ticket_id].append(_message_from(message))
        return [_ticket_from(row, threads[row.id]) for row in rows]

    def get(self, ticket_id: UUID) -> Ticket | None:
        row = self._session.get().execute(select(tickets).where(tickets.c.id == ticket_id)).first()
        return None if row is None else self._with_threads([row])[0]

    def add(self, ticket: Ticket) -> None:
        self.staged[ticket.id] = (None, ticket)

    def update(self, ticket: Ticket) -> None:
        self.staged[ticket.id] = (ticket.version, ticket)

    def for_borrower(self, borrower_id: str) -> list[Ticket]:
        c = tickets.c
        rows = (
            self._session.get()
            .execute(
                select(tickets)
                .where(c.borrower_id == borrower_id)
                .order_by(c.updated_at.desc(), c.id.desc())
            )
            .all()
        )
        return self._with_threads(rows)

    def list(
        self, status: TicketStatus | None, before: TicketPosition | None, limit: int
    ) -> list[Ticket]:
        c = tickets.c
        query = select(tickets).order_by(c.updated_at.desc(), c.id.desc()).limit(limit)
        if status is not None:
            query = query.where(c.status == status.value)
        if before is not None:
            query = query.where(
                tuple_(c.updated_at, c.id) < tuple_(before.updated_at, before.ticket_id)
            )
        return self._with_threads(self._session.get().execute(query).all())

    def reference_taken(self, reference: str) -> bool:
        found = self._session.get().execute(
            select(tickets.c.id).where(tickets.c.reference == reference)
        )
        return found.first() is not None

    def flush(self, connection: Connection) -> None:
        for ticket_id, (expected, ticket) in self.staged.items():
            if expected is None:
                self._insert(connection, ticket)
                continue
            result = connection.execute(
                update(tickets)
                .where(tickets.c.id == ticket_id, tickets.c.version == expected)
                .values(version=expected + 1, **_values(ticket))
            )
            if result.rowcount != 1:
                raise Conflict(f"ticket {ticket_id} changed since it was read")
            m = messages.c
            stored = connection.execute(
                select(func.coalesce(func.max(m.seq), 0)).where(m.ticket_id == ticket_id)
            ).scalar_one()
            new = [msg for msg in ticket.messages if msg.seq > stored]
            if new:
                connection.execute(
                    insert(messages), [_message_values(ticket_id, msg) for msg in new]
                )

    @staticmethod
    def _insert(connection: Connection, ticket: Ticket) -> None:
        # Serialise a borrower's ticket creations, then count what is committed.
        connection.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
            {"key": f"support.tickets:{ticket.borrower_id}"},
        )
        c = tickets.c
        active = connection.execute(
            select(func.count())
            .select_from(tickets)
            .where(c.borrower_id == ticket.borrower_id, c.status != TicketStatus.CLOSED.value)
        ).scalar_one()
        if ticket.is_active and active >= MAX_ACTIVE_TICKETS:
            raise Conflict("the borrower has too many open tickets")
        connection.execute(insert(tickets).values(id=ticket.id, version=1, **_values(ticket)))
        if ticket.messages:
            connection.execute(
                insert(messages), [_message_values(ticket.id, m) for m in ticket.messages]
            )


class _Outbox:
    def __init__(self) -> None:
        self.staged: list[DomainEvent] = []

    def append(self, events: Sequence[DomainEvent]) -> None:
        self.staged.extend(events)

    def flush(self, connection: Connection) -> None:
        if self.staged:
            connection.execute(
                insert(outbox),
                [
                    {
                        "event_id": uuid4(),
                        "event_type": e.event_type,
                        "aggregate_id": str(getattr(e, "ticket_id", "")),
                        "payload": event_payload(e),
                        "occurred_at": e.occurred_at,
                    }
                    for e in self.staged
                ],
            )


class _Audit:
    def __init__(self, session: _Session) -> None:
        self._session = session
        self.staged: list[AuditEntry] = []

    def append(self, entry: AuditEntry) -> None:
        self.staged.append(entry)

    def for_ticket(self, ticket_id: UUID) -> list[AuditEntry]:
        a = audit_log.c
        rows = self._session.get().execute(
            select(audit_log).where(a.ticket_id == ticket_id).order_by(a.id)
        )
        return [
            AuditEntry(
                _utc(row.occurred_at),
                row.actor_id,
                row.action,
                row.ticket_id,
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
                        "ticket_id": e.ticket_id,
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


class PostgresSupportUnitOfWork:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine
        self._session = _Session()
        self._tickets = _Tickets(self._session)
        self._outbox = _Outbox()
        self._audit = _Audit(self._session)
        self._idempotency = _Idempotency(self._session)

    @property
    def tickets(self) -> _Tickets:
        return self._tickets

    @property
    def outbox(self) -> _Outbox:
        return self._outbox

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
            self._tickets.flush(connection)
            self._outbox.flush(connection)
            self._audit.flush(connection)
            self._idempotency.flush(connection)
            connection.commit()
        except IntegrityError as error:
            connection.rollback()
            self._discard()
            if getattr(error.orig, "sqlstate", None) == UNIQUE_VIOLATION:
                raise Conflict("conflicting write to support storage") from error
            raise
        except BaseException:
            connection.rollback()
            self._discard()
            raise
        for expected, ticket in self._tickets.staged.values():
            ticket.version = 1 if expected is None else expected + 1
        self._discard()

    def _discard(self) -> None:
        self._tickets.staged.clear()
        self._outbox.staged.clear()
        self._audit.staged.clear()
        self._idempotency.staged.clear()
