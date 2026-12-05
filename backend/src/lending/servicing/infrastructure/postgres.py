"""PostgreSQL adapters for the servicing context (SQLAlchemy Core, psycopg 3).

Same guarantees as the in-memory adapter (ADR 0003): one transaction per unit of work, writes
flushed at commit, stale writes rejected by the loan's version, duplicate keys surfaced as
`Conflict`. A loan is stored as one JSON document plus columns for lookups; its journal entries
are also copied to an append-only table for audit.

The schema is owned by the Alembic migrations in `backend/migrations/`; these table definitions
must match them.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date, datetime
from decimal import Decimal
from types import TracebackType
from typing import Any, Self
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    DateTime,
    Engine,
    Identity,
    Index,
    Integer,
    MetaData,
    PrimaryKeyConstraint,
    Table,
    Text,
    insert,
    select,
    update,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError

from lending.servicing.domain.loan import (
    MOBILE_MONEY,
    AttemptStatus,
    Instalment,
    JournalEntry,
    JournalLine,
    Loan,
    LoanStatus,
    LoanTerms,
    PaymentAttempt,
)
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord
from lending.shared.domain.model import DomainEvent
from lending.shared.domain.money import Money
from lending.shared.infrastructure.outbox_feed import PostgresOutboxFeed

SCHEMA = "servicing"
UNIQUE_VIOLATION = "23505"

metadata = MetaData(schema=SCHEMA)

loans = Table(
    "loans",
    metadata,
    Column("id", PG_UUID(as_uuid=True), primary_key=True),
    Column("borrower_id", Text, nullable=False),
    Column("status", Text, nullable=False),
    Column("opened_at", DateTime(timezone=True), nullable=False),
    Column("has_open_payments", Boolean, nullable=False),
    Column("version", Integer, nullable=False),
    Column("document", JSONB, nullable=False),
    Index("ix_loans_borrower", "borrower_id", "opened_at"),
    Index("ix_loans_status", "status", "opened_at"),
    Index("ix_loans_open_payments", "has_open_payments"),
)

journal_entries = Table(
    "journal_entries",
    metadata,
    Column("id", Text, primary_key=True),
    Column("loan_id", PG_UUID(as_uuid=True), nullable=False),
    Column("posted_at", DateTime(timezone=True), nullable=False),
    Column("memo", Text, nullable=False),
    Column("lines", JSONB, nullable=False),
    Index("ix_journal_entries_loan", "loan_id", "posted_at"),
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

outbox = Table(
    "outbox",
    metadata,
    Column("position", BigInteger, Identity(), primary_key=True),
    Column("event_id", PG_UUID(as_uuid=True), nullable=False, unique=True),
    Column("event_type", Text, nullable=False),
    Column("aggregate_id", Text, nullable=False),
    Column("payload", JSONB, nullable=False),
    Column("occurred_at", DateTime(timezone=True), nullable=False),
)


# --- Documents -----------------------------------------------------------------------------


def _money(m: Money) -> dict[str, str]:
    return {"amount": f"{m.amount:f}", "currency": m.currency}


def _from_money(d: dict[str, str]) -> Money:
    return Money(Decimal(d["amount"]), d["currency"])


def _attempt(a: PaymentAttempt) -> dict[str, Any]:
    return {
        "id": str(a.id),
        "kind": a.kind,
        "amount": _money(a.amount),
        "msisdn": a.msisdn,
        "status": a.status.value,
        "created_at": a.created_at.isoformat(),
        "updated_at": a.updated_at.isoformat(),
        "method": a.method,
        "checkout_url": a.checkout_url,
        "reason": a.reason,
    }


def _from_attempt(d: dict[str, Any]) -> PaymentAttempt:
    return PaymentAttempt(
        id=UUID(d["id"]),
        kind=d["kind"],
        amount=_from_money(d["amount"]),
        msisdn=d["msisdn"],
        status=AttemptStatus(d["status"]),
        created_at=datetime.fromisoformat(d["created_at"]),
        updated_at=datetime.fromisoformat(d["updated_at"]),
        # Attempts stored before card payments (ADR 0017) are mobile money.
        method=d.get("method", MOBILE_MONEY),
        checkout_url=d.get("checkout_url"),
        reason=d.get("reason"),
    )


def _lines(entry: JournalEntry) -> list[dict[str, Any]]:
    return [
        {"account": x.account, "debit": _money(x.debit), "credit": _money(x.credit)}
        for x in entry.lines
    ]


def _entry(e: JournalEntry) -> dict[str, Any]:
    return {"id": e.id, "posted_at": e.posted_at.isoformat(), "memo": e.memo, "lines": _lines(e)}


def _from_entry(d: dict[str, Any]) -> JournalEntry:
    return JournalEntry(
        id=d["id"],
        posted_at=datetime.fromisoformat(d["posted_at"]),
        memo=d["memo"],
        lines=tuple(
            JournalLine(x["account"], _from_money(x["debit"]), _from_money(x["credit"]))
            for x in d["lines"]
        ),
    )


def _iso(value: datetime | None) -> str | None:
    return None if value is None else value.isoformat()


def _from_iso(value: str | None) -> datetime | None:
    return None if value is None else datetime.fromisoformat(value)


def loan_document(loan: Loan) -> dict[str, Any]:
    t = loan.terms
    return {
        "terms": {
            "product_id": t.product_id,
            "principal": _money(t.principal),
            "amount_received": _money(t.amount_received),
            "fees": _money(t.fees),
            "total_interest": _money(t.total_interest),
            "total_repayable": _money(t.total_repayable),
            "accepted_at": t.accepted_at.isoformat(),
            "late_fee_percent": f"{t.late_fee_percent:f}",
            "instalments": [
                {"number": i.number, "due_date": i.due_date.isoformat(), "amount": _money(i.amount)}
                for i in t.instalments
            ],
        },
        "payouts": [_attempt(a) for a in loan.payouts],
        "repayments": [_attempt(a) for a in loan.repayments],
        "journal": [_entry(e) for e in loan.journal],
        "activated_at": _iso(loan.activated_at),
        "closed_at": _iso(loan.closed_at),
    }


def loan_from(row: Any) -> Loan:
    d = row.document
    t = d["terms"]
    return Loan(
        id=row.id,
        borrower_id=row.borrower_id,
        terms=LoanTerms(
            product_id=t["product_id"],
            principal=_from_money(t["principal"]),
            amount_received=_from_money(t["amount_received"]),
            fees=_from_money(t["fees"]),
            total_interest=_from_money(t["total_interest"]),
            total_repayable=_from_money(t["total_repayable"]),
            accepted_at=datetime.fromisoformat(t["accepted_at"]),
            # Loans opened before late fees (ADR 0033) have none.
            late_fee_percent=Decimal(t.get("late_fee_percent", "0")),
            instalments=tuple(
                Instalment(i["number"], date.fromisoformat(i["due_date"]), _from_money(i["amount"]))
                for i in t["instalments"]
            ),
        ),
        status=LoanStatus(row.status),
        opened_at=row.opened_at,
        payouts=[_from_attempt(a) for a in d["payouts"]],
        repayments=[_from_attempt(a) for a in d["repayments"]],
        journal=[_from_entry(e) for e in d["journal"]],
        activated_at=_from_iso(d["activated_at"]),
        closed_at=_from_iso(d["closed_at"]),
        version=row.version,
    )


def _row(loan: Loan) -> dict[str, Any]:
    return {
        "borrower_id": loan.borrower_id,
        "status": loan.status.value,
        "opened_at": loan.opened_at,
        "has_open_payments": any(a.open for a in (*loan.payouts, *loan.repayments)),
        "document": loan_document(loan),
    }


def _json(value: object) -> Any:
    if value is None or isinstance(value, bool | int | str):
        return value
    if isinstance(value, Money):
        return _money(value)
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, UUID):
        return str(value)
    return str(value)


def _outbox_row(event: DomainEvent) -> dict[str, Any]:
    return {
        "event_id": uuid4(),
        "event_type": event.event_type,
        "aggregate_id": str(getattr(event, "loan_id", "")),
        "payload": {k: _json(v) for k, v in vars(event).items()},
        "occurred_at": event.occurred_at,
    }


# --- Unit of work --------------------------------------------------------------------------


class PostgresServicingStore:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def unit_of_work(self) -> PostgresServicingUnitOfWork:
        return PostgresServicingUnitOfWork(self.engine)

    def outbox_feed(self) -> PostgresOutboxFeed:
        """Read-only access to committed events, for other contexts (ADR 0012)."""
        return PostgresOutboxFeed(self.engine, outbox, "position")


class _Session:
    def __init__(self) -> None:
        self.connection: Connection | None = None

    def get(self) -> Connection:
        if self.connection is None:
            raise RuntimeError("unit of work used outside its `with` block")
        return self.connection


class _Loans:
    def __init__(self, session: _Session) -> None:
        self._session = session
        self.staged: dict[UUID, tuple[Loan, int | None]] = {}
        self._read: dict[UUID, int] = {}

    def _rows(self, query: Any) -> list[Loan]:
        found = [loan_from(r) for r in self._session.get().execute(query).all()]
        for loan in found:
            self._read[loan.id] = loan.version
        return found

    def get(self, loan_id: UUID) -> Loan | None:
        found = self._rows(select(loans).where(loans.c.id == loan_id))
        return found[0] if found else None

    def add(self, loan: Loan) -> None:
        self.staged[loan.id] = (loan, None)

    def update(self, loan: Loan) -> None:
        self.staged[loan.id] = (loan, self._read.get(loan.id, loan.version))

    def for_borrower(self, borrower_id: str) -> list[Loan]:
        c = loans.c
        return self._rows(
            select(loans).where(c.borrower_id == borrower_id).order_by(c.opened_at.desc())
        )

    def with_open_payments(self) -> list[UUID]:
        c = loans.c
        rows = self._session.get().execute(select(c.id).where(c.has_open_payments)).all()
        return [r.id for r in rows]

    def with_repayment(self, payment_id: UUID) -> UUID | None:
        c = loans.c
        query = select(c.id).where(c.document["repayments"].contains([{"id": str(payment_id)}]))
        row = self._session.get().execute(query).first()
        return None if row is None else row.id

    def all_loans(self, status: str | None = None) -> list[Loan]:
        c = loans.c
        query = select(loans).order_by(c.opened_at.desc(), c.id)
        if status is not None:
            query = query.where(c.status == status)
        return self._rows(query)

    def list(self, status: str | None, limit: int, borrower_id: str | None = None) -> list[Loan]:
        c = loans.c
        query = select(loans).order_by(c.opened_at.desc(), c.id).limit(limit)
        if status is not None:
            query = query.where(c.status == status)
        if borrower_id is not None:
            query = query.where(c.borrower_id == borrower_id)
        return self._rows(query)

    def flush(self, connection: Connection) -> None:
        for loan, expected in self.staged.values():
            if expected is None:
                connection.execute(insert(loans).values(id=loan.id, version=1, **_row(loan)))
            else:
                result = connection.execute(
                    update(loans)
                    .where(loans.c.id == loan.id, loans.c.version == expected)
                    .values(version=expected + 1, **_row(loan))
                )
                if result.rowcount != 1:
                    raise Conflict(f"loan {loan.id} was modified concurrently")
            existing = {
                r.id
                for r in connection.execute(
                    select(journal_entries.c.id).where(journal_entries.c.loan_id == loan.id)
                ).all()
            }
            new = [e for e in loan.journal if e.id not in existing]
            if new:
                connection.execute(
                    insert(journal_entries),
                    [
                        {
                            "id": e.id,
                            "loan_id": loan.id,
                            "posted_at": e.posted_at,
                            "memo": e.memo,
                            "lines": _lines(e),
                        }
                        for e in new
                    ],
                )


class _Idempotency:
    def __init__(self, session: _Session) -> None:
        self._session = session
        self.staged: dict[tuple[str, str], IdempotencyRecord] = {}

    def get(self, scope: str, key: str) -> IdempotencyRecord | None:
        if (scope, key) in self.staged:
            return self.staged[(scope, key)]
        c = idempotency_keys.c
        row = (
            self._session.get()
            .execute(
                select(c.fingerprint, c.resource_id, c.response).where(
                    c.scope == scope, c.key == key
                )
            )
            .one_or_none()
        )
        return None if row is None else IdempotencyRecord(*row)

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


class _Outbox:
    def __init__(self) -> None:
        self.staged: list[DomainEvent] = []

    def append(self, events: Sequence[DomainEvent]) -> None:
        self.staged.extend(events)

    def flush(self, connection: Connection) -> None:
        if self.staged:
            connection.execute(insert(outbox), [_outbox_row(e) for e in self.staged])


class PostgresServicingUnitOfWork:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine
        self._session = _Session()
        self.loans = _Loans(self._session)
        self.idempotency = _Idempotency(self._session)
        self.outbox = _Outbox()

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
            self.loans.flush(connection)
            self.idempotency.flush(connection)
            self.outbox.flush(connection)
            connection.commit()
        except IntegrityError as error:
            connection.rollback()
            self._discard()
            if getattr(error.orig, "sqlstate", None) == UNIQUE_VIOLATION:
                raise Conflict("conflicting write to servicing storage") from error
            raise
        except BaseException:
            connection.rollback()
            self._discard()
            raise
        for loan, expected in self.loans.staged.values():
            loan.version = 1 if expected is None else expected + 1
        self._discard()

    def _discard(self) -> None:
        self.loans.staged.clear()
        self.idempotency.staged.clear()
        self.outbox.staged.clear()
