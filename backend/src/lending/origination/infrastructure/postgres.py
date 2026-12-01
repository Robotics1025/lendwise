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

import builtins
import logging
import os
import time
from collections.abc import Mapping, Sequence
from datetime import UTC, date, datetime
from decimal import Decimal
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
    event,
    func,
    insert,
    select,
    text,
    tuple_,
    update,
)
from sqlalchemy.dialects.postgresql import ARRAY, CHAR, JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError

from lending.origination.application.queries import (
    ApplicationFilter,
    DecisionFact,
    Position,
    RecordedEvent,
    decode_cursor,
    encode_cursor,
)
from lending.origination.domain.applicant import ApplicantProfile
from lending.origination.domain.loan_application import (
    ApplicationStatus,
    Decision,
    DecisionOutcome,
    LoanApplication,
)
from lending.origination.domain.offer import Acceptance, Offer
from lending.origination.domain.quote import FeeCharge, Instalment, Quote
from lending.origination.infrastructure.event_payload import aggregate_id, to_json
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord
from lending.shared.domain.income import parse_income_source
from lending.shared.domain.model import DomainEvent
from lending.shared.domain.money import Money
from lending.shared.infrastructure.outbox_feed import PostgresOutboxFeed

SCHEMA = "origination"
UNIQUE_VIOLATION = "23505"

metadata = MetaData(schema=SCHEMA)

_STATUSES = ", ".join(f"'{s.value}'" for s in ApplicationStatus)
_OUTCOMES = ", ".join(f"'{o.value}'" for o in DecisionOutcome)
_OPEN = "status IN ('submitted', 'in_review')"
# An open application has no decision; a decided one has a complete decision record.
DECISION_IFF_DECIDED = (
    f"({_OPEN} AND decision_outcome IS NULL AND decision_actor_id IS NULL"
    " AND decision_note IS NULL AND reason_codes IS NULL AND decided_at IS NULL)"
    f" OR (NOT {_OPEN} AND decision_outcome IS NOT NULL AND decision_actor_id IS NOT NULL"
    " AND decision_note IS NOT NULL AND reason_codes IS NOT NULL AND decided_at IS NOT NULL)"
)
STATUS_MATCHES_OUTCOME = (
    f"{_OPEN}"
    " OR (status IN ('approved', 'offer_accepted', 'offer_expired')"
    " AND decision_outcome = 'approve')"
    " OR (status = 'rejected' AND decision_outcome = 'reject')"
)
OFFER_CONSISTENT = (
    "(offer IS NULL) = (offer_expires_at IS NULL)"
    " AND (offer IS NULL OR decision_outcome = 'approve')"
    " AND (status NOT IN ('offer_accepted', 'offer_expired') OR offer IS NOT NULL)"
)
ACCEPTANCE_IFF_ACCEPTED = (
    "(status = 'offer_accepted') = (acceptance IS NOT NULL)"
    " AND (acceptance IS NULL) = (offer_accepted_at IS NULL)"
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
    # Renamed from term_months, with term_unit added, by migration 0006 (ADR 0007).
    Column("term", Integer, nullable=False),
    Column("term_unit", String(8), nullable=False),
    Column("submitted_at", DateTime(timezone=True), nullable=False),
    Column("status", String(16), nullable=False),
    Column("decision_outcome", String(16), nullable=True),
    Column("decision_actor_id", Text, nullable=True),
    # Internal staff note (was decision_reason before migration 0002). Never shown to borrowers.
    Column("decision_note", Text, nullable=True),
    Column("decided_at", DateTime(timezone=True), nullable=True),
    Column("version", Integer, nullable=False),
    Column("applicant", JSONB(none_as_null=True), nullable=True),
    Column("sla_due_at", DateTime(timezone=True), nullable=False),
    Column("assignee_id", Text, nullable=True),
    Column("reason_codes", ARRAY(Text), nullable=True),
    Column("offer", JSONB(none_as_null=True), nullable=True),
    Column("offer_expires_at", DateTime(timezone=True), nullable=True),
    Column("offer_accepted_at", DateTime(timezone=True), nullable=True),
    Column("acceptance", JSONB(none_as_null=True), nullable=True),
    CheckConstraint("amount > 0", name="ck_loan_applications_amount_positive"),
    CheckConstraint("term > 0", name="ck_loan_applications_term_positive"),
    CheckConstraint("term_unit IN ('day', 'month')", name="ck_loan_applications_term_unit"),
    CheckConstraint("product_version > 0", name="ck_loan_applications_product_version_positive"),
    CheckConstraint("version > 0", name="ck_loan_applications_version_positive"),
    CheckConstraint(f"status IN ({_STATUSES})", name="ck_loan_applications_status"),
    CheckConstraint(
        f"decision_outcome IS NULL OR decision_outcome IN ({_OUTCOMES})",
        name="ck_loan_applications_decision_outcome",
    ),
    CheckConstraint(DECISION_IFF_DECIDED, name="ck_loan_applications_decision_iff_decided"),
    CheckConstraint(STATUS_MATCHES_OUTCOME, name="ck_loan_applications_status_matches_outcome"),
    CheckConstraint(
        "status <> 'in_review' OR assignee_id IS NOT NULL",
        name="ck_loan_applications_in_review_assigned",
    ),
    CheckConstraint(OFFER_CONSISTENT, name="ck_loan_applications_offer_consistent"),
    CheckConstraint(ACCEPTANCE_IFF_ACCEPTED, name="ck_loan_applications_acceptance_iff_accepted"),
    # Keyset pagination: newest first, ties broken by id (Task B5).
    Index("ix_loan_applications_submitted", "submitted_at", "id"),
    Index("ix_loan_applications_borrower_submitted", "borrower_id", "submitted_at", "id"),
    # The offer-expiry job scans approved offers by expiry.
    Index(
        "ix_loan_applications_offer_due",
        "offer_expires_at",
        postgresql_where=text("status = 'approved'"),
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
    engine = create_engine(url, **kwargs)
    _log_slow_queries(engine)
    return engine


_slow_query_logger = logging.getLogger("lending.performance")


def _log_slow_queries(engine: Engine) -> None:
    """Warn about any SQL statement slower than `SLOW_QUERY_MS` (default 200 ms).

    Only the statement text is logged, never its parameters, so no borrower data reaches the logs.
    """
    raw = os.environ.get("SLOW_QUERY_MS", "").strip()
    try:
        threshold = float(raw) if raw else 200.0
    except ValueError:
        threshold = 200.0

    @event.listens_for(engine, "before_cursor_execute")
    def _start(conn: Any, *_: Any) -> None:
        conn.info.setdefault("lending_query_start", []).append(time.perf_counter())

    @event.listens_for(engine, "after_cursor_execute")
    def _end(conn: Any, _cursor: Any, statement: str, *_: Any) -> None:
        starts = conn.info.get("lending_query_start")
        if not starts:
            return
        elapsed_ms = (time.perf_counter() - starts.pop()) * 1000
        if elapsed_ms >= threshold:
            _slow_query_logger.warning(
                "slow query took %.0f ms: %s", elapsed_ms, " ".join(statement.split())[:500]
            )


# --- Mapping -------------------------------------------------------------------------------


def _utc(value: datetime) -> datetime:
    return value.astimezone(UTC)


def _money_json(value: Money) -> dict[str, str]:
    return {"amount": f"{value.amount:f}", "currency": value.currency}


def _money_from(data: Mapping[str, str]) -> Money:
    return Money(Decimal(data["amount"]), data["currency"])


def _optional_money_json(value: Money | None) -> dict[str, str] | None:
    return None if value is None else _money_json(value)


def _optional_money_from(data: Mapping[str, str] | None) -> Money | None:
    return None if data is None else _money_from(data)


def _applicant_json(profile: ApplicantProfile) -> dict[str, Any]:
    return {
        "nin": profile.nin,
        "date_of_birth": profile.date_of_birth.isoformat(),
        "mobile_money_number": profile.mobile_money_number,
        "income_source": None if profile.income_source is None else profile.income_source.value,
        "monthly_income": _optional_money_json(profile.monthly_income),
        "existing_loans": _optional_money_json(profile.existing_loans),
        "purpose": profile.purpose,
        "weekly_affordable_repayment": _optional_money_json(profile.weekly_affordable_repayment),
    }


def _applicant_from(data: Mapping[str, Any]) -> ApplicantProfile:
    return ApplicantProfile(
        nin=data["nin"],
        date_of_birth=date.fromisoformat(data["date_of_birth"]),
        mobile_money_number=data["mobile_money_number"],
        income_source=(
            None
            if data.get("income_source") is None
            else parse_income_source(data["income_source"])
        ),
        monthly_income=_optional_money_from(data.get("monthly_income")),
        existing_loans=_optional_money_from(data.get("existing_loans")),
        purpose=data["purpose"],
        weekly_affordable_repayment=_optional_money_from(data.get("weekly_affordable_repayment")),
    )


def _offer_json(offer: Offer) -> dict[str, Any]:
    """The binding offer exactly as issued: every figure the borrower was shown."""
    quote = offer.quote
    return {
        "issued_at": offer.issued_at.isoformat(),
        "expires_at": offer.expires_at.isoformat(),
        "quote": {
            "product_id": quote.product_id,
            "product_version": quote.product_version,
            "currency": quote.currency,
            "principal": _money_json(quote.principal),
            "term": quote.term,
            "term_unit": quote.term_unit,
            "amount_received": _money_json(quote.amount_received),
            "fees": [{"name": f.name, "amount": _money_json(f.amount)} for f in quote.fees],
            "total_interest": _money_json(quote.total_interest),
            "total_repayable": _money_json(quote.total_repayable),
            "total_cost_of_credit": _money_json(quote.total_cost_of_credit),
            "monthly_interest_rate": f"{quote.monthly_interest_rate:f}",
            "annual_interest_rate": f"{quote.annual_interest_rate:f}",
            "interest_basis": quote.interest_basis,
            "first_due_date": quote.first_due_date.isoformat(),
            "instalments": [
                {
                    "number": i.number,
                    "due_date": i.due_date.isoformat(),
                    "principal": _money_json(i.principal),
                    "interest": _money_json(i.interest),
                    "amount": _money_json(i.amount),
                }
                for i in quote.instalments
            ],
            "quoted_at": quote.quoted_at.isoformat(),
        },
    }


def _offer_from(data: Mapping[str, Any]) -> Offer:
    q = data["quote"]
    quote = Quote(
        product_id=q["product_id"],
        product_version=q["product_version"],
        currency=q["currency"],
        principal=_money_from(q["principal"]),
        term=q["term"],
        term_unit=q["term_unit"],
        amount_received=_money_from(q["amount_received"]),
        fees=tuple(FeeCharge(f["name"], _money_from(f["amount"])) for f in q["fees"]),
        total_interest=_money_from(q["total_interest"]),
        total_repayable=_money_from(q["total_repayable"]),
        total_cost_of_credit=_money_from(q["total_cost_of_credit"]),
        monthly_interest_rate=Decimal(q["monthly_interest_rate"]),
        annual_interest_rate=Decimal(q["annual_interest_rate"]),
        interest_basis=q["interest_basis"],
        first_due_date=date.fromisoformat(q["first_due_date"]),
        instalments=tuple(
            Instalment(
                number=i["number"],
                due_date=date.fromisoformat(i["due_date"]),
                principal=_money_from(i["principal"]),
                interest=_money_from(i["interest"]),
                amount=_money_from(i["amount"]),
            )
            for i in q["instalments"]
        ),
        quoted_at=datetime.fromisoformat(q["quoted_at"]),
    )
    return Offer(
        quote=quote,
        issued_at=datetime.fromisoformat(data["issued_at"]),
        expires_at=datetime.fromisoformat(data["expires_at"]),
    )


def _acceptance_json(acceptance: Acceptance) -> dict[str, Any]:
    return {
        "accepted_at": acceptance.accepted_at.isoformat(),
        "total_repayable": _money_json(acceptance.total_repayable),
        "confirmation_text": acceptance.confirmation_text,
    }


def _acceptance_from(data: Mapping[str, Any]) -> Acceptance:
    return Acceptance(
        accepted_at=datetime.fromisoformat(data["accepted_at"]),
        total_repayable=_money_from(data["total_repayable"]),
        confirmation_text=data["confirmation_text"],
    )


def _application_from_row(row: Row[Any]) -> LoanApplication:
    m = row._mapping
    decision: Decision | None = None
    if m["decision_outcome"] is not None:
        decision = Decision(
            outcome=DecisionOutcome(m["decision_outcome"]),
            actor_id=m["decision_actor_id"],
            reason_codes=tuple(m["reason_codes"]),
            note=m["decision_note"],
            decided_at=_utc(m["decided_at"]),
        )
    return LoanApplication(
        id=m["id"],
        borrower_id=m["borrower_id"],
        product_id=m["product_id"],
        product_version=m["product_version"],
        amount=Money(Decimal(m["amount"]), m["currency"]),
        term=m["term"],
        term_unit=m["term_unit"],
        submitted_at=_utc(m["submitted_at"]),
        sla_due_at=_utc(m["sla_due_at"]),
        status=ApplicationStatus(m["status"]),
        decision=decision,
        applicant=None if m["applicant"] is None else _applicant_from(m["applicant"]),
        assignee_id=m["assignee_id"],
        offer=None if m["offer"] is None else _offer_from(m["offer"]),
        acceptance=None if m["acceptance"] is None else _acceptance_from(m["acceptance"]),
        version=m["version"],
    )


def _mutable_columns(application: LoanApplication) -> dict[str, Any]:
    """Columns a command can change after submission."""
    decision, offer, acceptance = (
        application.decision,
        application.offer,
        application.acceptance,
    )
    return {
        "status": application.status.value,
        "assignee_id": application.assignee_id,
        "decision_outcome": None if decision is None else decision.outcome.value,
        "decision_actor_id": None if decision is None else decision.actor_id,
        "decision_note": None if decision is None else decision.note,
        "reason_codes": None if decision is None else list(decision.reason_codes),
        "decided_at": None if decision is None else decision.decided_at,
        "offer": None if offer is None else _offer_json(offer),
        "offer_expires_at": None if offer is None else offer.expires_at,
        "offer_accepted_at": None if acceptance is None else acceptance.accepted_at,
        "acceptance": None if acceptance is None else _acceptance_json(acceptance),
    }


def _outbox_row(event: DomainEvent) -> dict[str, Any]:
    aggregate = aggregate_id(event)
    if aggregate is None:
        raise TypeError(f"{event.event_type} has no application_id to use as aggregate id")
    return {
        "event_id": uuid4(),
        "event_type": event.event_type,
        "aggregate_id": aggregate,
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

    def outbox_feed(self) -> PostgresOutboxFeed:
        """Read-only access to committed events, for other contexts (ADR 0012)."""
        return PostgresOutboxFeed(self.engine, outbox, "id")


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
                        term=application.term,
                        term_unit=application.term_unit,
                        submitted_at=application.submitted_at,
                        sla_due_at=application.sla_due_at,
                        applicant=None
                        if application.applicant is None
                        else _applicant_json(application.applicant),
                        version=application.version + 1,
                        **_mutable_columns(application),
                    )
                )
                continue
            result = connection.execute(
                update(loan_applications)
                .where(loan_applications.c.id == app_id)
                .where(loan_applications.c.version == expected)
                .values(version=expected + 1, **_mutable_columns(application))
            )
            if result.rowcount != 1:
                raise Conflict(f"application {app_id} was modified concurrently")


class _PostgresQueries:
    def __init__(self, session: _Session) -> None:
        self._session = session

    def list(
        self, filter: ApplicationFilter, cursor: str | None, limit: int
    ) -> builtins.tuple[builtins.list[LoanApplication], str | None]:
        c = loan_applications.c
        query = select(loan_applications)
        if filter.borrower_id is not None:
            query = query.where(c.borrower_id == filter.borrower_id)
        if filter.statuses:
            query = query.where(c.status.in_(filter.statuses))
        if filter.assignee_id is not None:
            query = query.where(c.assignee_id == filter.assignee_id)
        if cursor is not None:
            after = decode_cursor(cursor)
            query = query.where(tuple_(c.submitted_at, c.id) < tuple_(after.submitted_at, after.id))
        query = query.order_by(c.submitted_at.desc(), c.id.desc()).limit(limit + 1)
        page = [_application_from_row(row) for row in self._session.get().execute(query)]
        if len(page) <= limit:
            return page, None
        last = page[limit - 1]
        return page[:limit], encode_cursor(Position(last.submitted_at, last.id))

    def events(self, application_id: UUID) -> builtins.list[RecordedEvent]:
        rows = self._session.get().execute(
            select(outbox.c.event_type, outbox.c.occurred_at, outbox.c.payload)
            .where(outbox.c.aggregate_id == application_id)
            .order_by(outbox.c.id)
        )
        return [RecordedEvent(r.event_type, _utc(r.occurred_at), r.payload) for r in rows]

    def open_sla_deadlines(self) -> builtins.list[datetime]:
        c = loan_applications.c
        rows = self._session.get().execute(
            select(c.sla_due_at).where(c.status.in_(("submitted", "in_review")))
        )
        return [_utc(r.sla_due_at) for r in rows]

    def decisions_since(self, since: datetime) -> builtins.list[DecisionFact]:
        c = loan_applications.c
        rows = self._session.get().execute(
            select(c.submitted_at, c.decided_at, c.decision_outcome).where(c.decided_at > since)
        )
        return [
            DecisionFact(_utc(r.submitted_at), _utc(r.decided_at), r.decision_outcome) for r in rows
        ]

    def submissions_since(self, since: datetime) -> builtins.list[datetime]:
        c = loan_applications.c
        rows = self._session.get().execute(select(c.submitted_at).where(c.submitted_at > since))
        return [_utc(r.submitted_at) for r in rows]

    def offers_due(self, now: datetime) -> builtins.list[UUID]:
        c = loan_applications.c
        rows = self._session.get().execute(
            select(c.id)
            .where(c.status == "approved", c.offer_expires_at <= now)
            .order_by(c.offer_expires_at)
        )
        return [r.id for r in rows]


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
        self._queries = _PostgresQueries(self._session)
        self._idempotency = _PostgresIdempotency(self._session)
        self._outbox = _PostgresOutbox()

    @property
    def applications(self) -> _PostgresApplications:
        return self._applications

    @property
    def queries(self) -> _PostgresQueries:
        return self._queries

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
