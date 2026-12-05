"""PostgreSQL adapters for the credit context (SQLAlchemy Core, psycopg 3).

Same guarantees as the in-memory adapter (ADR 0003): one transaction per unit of work, writes
flushed at commit, stale writes rejected by optimistic concurrency on version columns, and
duplicate keys surfaced as `Conflict`. Limit history rows are append-only.

The schema is owned by the Alembic migrations in `backend/migrations/`; these table definitions
must match them (a drift test checks it).
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, datetime
from decimal import Decimal
from types import TracebackType
from typing import Any, Self
from uuid import uuid4

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Engine,
    ForeignKey,
    Identity,
    Index,
    Integer,
    MetaData,
    Numeric,
    PrimaryKeyConstraint,
    RowMapping,
    String,
    Table,
    Text,
    func,
    insert,
    select,
    text,
    update,
)
from sqlalchemy.dialects.postgresql import CHAR, JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError

from lending.credit.domain.events import POLICY_AGGREGATE_ID
from lending.credit.domain.ladder import BorrowerLimit, LimitCause, LimitChange
from lending.credit.domain.policy import (
    LimitLevel,
    LimitPolicy,
    LimitPolicyTerms,
    PolicyStatus,
    PolicyVersion,
)
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord
from lending.shared.domain.model import DomainEvent
from lending.shared.domain.money import Money
from lending.shared.infrastructure.outbox_feed import PostgresOutboxFeed

SCHEMA = "credit"
UNIQUE_VIOLATION = "23505"
# The lender has one limit policy; its header row carries the concurrency token.
POLICY_ID = "lender"

metadata = MetaData(schema=SCHEMA)

_POLICY_STATUSES = ", ".join(f"'{s.value}'" for s in PolicyStatus)
_CAUSES = ", ".join(f"'{c.value}'" for c in LimitCause)

limit_policies = Table(
    "limit_policies",
    metadata,
    Column("id", Text, primary_key=True),
    Column("version", Integer, nullable=False),
    CheckConstraint("version > 0", name="ck_limit_policies_version_positive"),
)

limit_policy_versions = Table(
    "limit_policy_versions",
    metadata,
    Column("number", Integer, primary_key=True),
    Column("levels", JSONB, nullable=False),
    Column("start_level", Integer, nullable=False),
    Column("default_after_days", Integer, nullable=False),
    # The smallest loan (ADR 0032); NULL on versions written before pricing moved onto levels.
    Column("min_amount", Numeric(18, 4), nullable=True),
    Column("status", String(16), nullable=False),
    Column("author_id", Text, nullable=False),
    Column("approver_id", Text, nullable=True),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("last_edited_at", DateTime(timezone=True), nullable=False),
    Column("published_at", DateTime(timezone=True), nullable=True),
    Column("retired_at", DateTime(timezone=True), nullable=True),
    CheckConstraint("number > 0", name="ck_limit_policy_versions_number_positive"),
    CheckConstraint(f"status IN ({_POLICY_STATUSES})", name="ck_limit_policy_versions_status"),
    CheckConstraint(
        "(status = 'draft') = (approver_id IS NULL)"
        " AND (approver_id IS NULL) = (published_at IS NULL)"
        " AND (status = 'retired') = (retired_at IS NOT NULL)",
        name="ck_limit_policy_versions_lifecycle",
    ),
    CheckConstraint(
        "approver_id IS NULL OR approver_id <> author_id",
        name="ck_limit_policy_versions_maker_checker",
    ),
    CheckConstraint(
        "start_level > 0 AND default_after_days > 0", name="ck_limit_policy_versions_positive"
    ),
    Index(
        "ux_limit_policy_versions_one_published",
        "status",
        unique=True,
        postgresql_where=text("status = 'published'"),
    ),
    Index(
        "ux_limit_policy_versions_one_draft",
        "status",
        unique=True,
        postgresql_where=text("status = 'draft'"),
    ),
)

borrower_limits = Table(
    "borrower_limits",
    metadata,
    Column("borrower_id", Text, primary_key=True),
    Column("level", Integer, nullable=False),
    Column("frozen", Boolean, nullable=False),
    Column("manual_limit", Numeric(20, 2, asdecimal=True), nullable=True),
    Column("currency", CHAR(3), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    Column("version", Integer, nullable=False),
    CheckConstraint("level > 0", name="ck_borrower_limits_level_positive"),
    CheckConstraint(
        "manual_limit IS NULL OR manual_limit >= 0", name="ck_borrower_limits_manual_non_negative"
    ),
    CheckConstraint("version > 0", name="ck_borrower_limits_version_positive"),
)

borrower_limit_changes = Table(
    "borrower_limit_changes",
    metadata,
    Column("id", BigInteger, Identity(always=True), primary_key=True),
    Column(
        "borrower_id",
        Text,
        ForeignKey(f"{SCHEMA}.borrower_limits.borrower_id", name="fk_limit_changes_borrower"),
        nullable=False,
    ),
    Column("at", DateTime(timezone=True), nullable=False),
    Column("from_limit", Numeric(20, 2, asdecimal=True), nullable=False),
    Column("to_limit", Numeric(20, 2, asdecimal=True), nullable=False),
    Column("currency", CHAR(3), nullable=False),
    Column("cause", String(16), nullable=False),
    Column("actor_id", Text, nullable=True),
    Column("reason", Text, nullable=True),
    CheckConstraint(f"cause IN ({_CAUSES})", name="ck_borrower_limit_changes_cause"),
    CheckConstraint(
        "cause <> 'manual' OR (actor_id IS NOT NULL AND reason IS NOT NULL)",
        name="ck_borrower_limit_changes_manual_audited",
    ),
    CheckConstraint(
        "from_limit >= 0 AND to_limit >= 0", name="ck_borrower_limit_changes_non_negative"
    ),
    Index("ix_borrower_limit_changes_borrower", "borrower_id", "id"),
)

outbox = Table(
    "outbox",
    metadata,
    Column("id", BigInteger, Identity(always=True), primary_key=True),
    Column("event_id", PG_UUID(as_uuid=True), nullable=False, unique=True),
    Column("event_type", Text, nullable=False),
    # A borrower id, or "limit-policy" for policy events.
    Column("aggregate_id", Text, nullable=False),
    Column("payload", JSONB, nullable=False),
    Column("occurred_at", DateTime(timezone=True), nullable=False),
    Column("recorded_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
    Column("published_at", DateTime(timezone=True), nullable=True),
    Index("ix_credit_outbox_unpublished", "id", postgresql_where=text("published_at IS NULL")),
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
    PrimaryKeyConstraint("scope", "key", name="pk_credit_idempotency_keys"),
)


# --- Mapping -------------------------------------------------------------------------------


def _utc(value: datetime) -> datetime:
    return value.astimezone(UTC)


def _opt_utc(value: datetime | None) -> datetime | None:
    return None if value is None else _utc(value)


def _levels_json(terms: LimitPolicyTerms) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for lv in terms.levels:
        item: dict[str, Any] = {"level": lv.level, "limit": f"{lv.limit.amount:f}"}
        if lv.monthly_interest_rate is not None:
            item["monthly_interest_rate"] = f"{lv.monthly_interest_rate:f}"
        if lv.fee_percent is not None:
            item["fee_percent"] = f"{lv.fee_percent:f}"
        if lv.late_fee_percent is not None:
            item["late_fee_percent"] = f"{lv.late_fee_percent:f}"
        out.append(item)
    return out


def _pct(value: object) -> Decimal | None:
    return None if value is None else Decimal(str(value))


def _version_from(m: RowMapping) -> PolicyVersion:
    return PolicyVersion(
        number=m["number"],
        terms=LimitPolicyTerms(
            levels=tuple(
                LimitLevel(
                    item["level"],
                    Money.of(item["limit"], "UGX"),
                    _pct(item.get("monthly_interest_rate")),
                    _pct(item.get("fee_percent")),
                    _pct(item.get("late_fee_percent")),
                )
                for item in m["levels"]
            ),
            start_level=m["start_level"],
            default_after_days=m["default_after_days"],
            min_amount=None
            if m["min_amount"] is None
            else Money.of(Decimal(m["min_amount"]).normalize(), "UGX"),
        ),
        status=PolicyStatus(m["status"]),
        author_id=m["author_id"],
        approver_id=m["approver_id"],
        created_at=_utc(m["created_at"]),
        last_edited_at=_utc(m["last_edited_at"]),
        published_at=_opt_utc(m["published_at"]),
        retired_at=_opt_utc(m["retired_at"]),
    )


def _version_row(v: PolicyVersion) -> dict[str, Any]:
    return {
        "number": v.number,
        "levels": _levels_json(v.terms),
        "start_level": v.terms.start_level,
        "default_after_days": v.terms.default_after_days,
        "min_amount": None if v.terms.min_amount is None else v.terms.min_amount.amount,
        "status": v.status.value,
        "author_id": v.author_id,
        "approver_id": v.approver_id,
        "created_at": v.created_at,
        "last_edited_at": v.last_edited_at,
        "published_at": v.published_at,
        "retired_at": v.retired_at,
    }


def _json(value: object) -> Any:
    if value is None or isinstance(value, bool | int | str):
        return value
    if isinstance(value, Money):
        return {"amount": f"{value.amount:f}", "currency": value.currency}
    if isinstance(value, Decimal):
        return f"{value:f}"
    if isinstance(value, datetime):
        return _utc(value).isoformat()
    raise TypeError(f"cannot serialise {type(value).__name__}")


def _outbox_row(event: DomainEvent) -> dict[str, Any]:
    fields = {k: _json(v) for k, v in vars(event).items()}
    return {
        "event_id": uuid4(),
        "event_type": event.event_type,
        "aggregate_id": getattr(event, "borrower_id", POLICY_AGGREGATE_ID),
        "payload": fields,
        "occurred_at": event.occurred_at,
    }


# --- Unit of work --------------------------------------------------------------------------


class PostgresCreditStore:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def unit_of_work(self) -> PostgresUnitOfWork:
        return PostgresUnitOfWork(self.engine)

    def outbox_feed(self) -> PostgresOutboxFeed:
        """Read-only access to committed events, for other contexts (ADR 0012)."""
        return PostgresOutboxFeed(self.engine, outbox, "id")


class _Session:
    def __init__(self) -> None:
        self.connection: Connection | None = None

    def get(self) -> Connection:
        if self.connection is None:
            raise RuntimeError("unit of work used outside its `with` block")
        return self.connection


class _Policies:
    def __init__(self, session: _Session) -> None:
        self._session = session
        self.staged: tuple[LimitPolicy, int | None] | None = None
        self._read: LimitPolicy | None = None
        self._loaded = False

    def get(self) -> LimitPolicy | None:
        if self.staged is not None:
            return self.staged[0]
        if not self._loaded:
            conn = self._session.get()
            header = conn.execute(
                select(limit_policies.c.version).where(limit_policies.c.id == POLICY_ID)
            ).one_or_none()
            if header is not None:
                rows = conn.execute(
                    select(limit_policy_versions).order_by(limit_policy_versions.c.number)
                )
                self._read = LimitPolicy(
                    versions=[_version_from(r._mapping) for r in rows], version=header.version
                )
            self._loaded = True
        return self._read

    def save(self, policy: LimitPolicy) -> None:
        if self.staged is not None and self.staged[0] is policy:
            return
        self.staged = (policy, policy.version if policy.version else None)

    def flush(self, connection: Connection) -> None:
        if self.staged is None:
            return
        policy, expected = self.staged
        if expected is None:
            connection.execute(insert(limit_policies).values(id=POLICY_ID, version=1))
        else:
            result = connection.execute(
                update(limit_policies)
                .where(limit_policies.c.id == POLICY_ID, limit_policies.c.version == expected)
                .values(version=expected + 1)
            )
            if result.rowcount != 1:
                raise Conflict("the limit policy was modified concurrently")
        # Lower numbers first: the retired version is updated before its successor publishes.
        for v in policy.versions:
            row = _version_row(v)
            stmt = pg_insert(limit_policy_versions).values(**row)
            connection.execute(
                stmt.on_conflict_do_update(
                    index_elements=["number"],
                    set_={k: stmt.excluded[k] for k in row if k != "number"},
                )
            )


class _Limits:
    def __init__(self, session: _Session) -> None:
        self._session = session
        self.staged: dict[str, tuple[BorrowerLimit, int | None]] = {}

    def get(self, borrower_id: str) -> BorrowerLimit | None:
        if borrower_id in self.staged:
            return self.staged[borrower_id][0]
        conn = self._session.get()
        row = conn.execute(
            select(borrower_limits).where(borrower_limits.c.borrower_id == borrower_id)
        ).one_or_none()
        return None if row is None else self._load(conn, row._mapping)

    def list_all(self) -> list[BorrowerLimit]:
        conn = self._session.get()
        rows = conn.execute(select(borrower_limits).order_by(borrower_limits.c.borrower_id))
        return [
            self.staged[r.borrower_id][0]
            if r.borrower_id in self.staged
            else self._load(conn, r._mapping)
            for r in rows
        ]

    @staticmethod
    def _load(conn: Connection, m: RowMapping) -> BorrowerLimit:
        c = borrower_limit_changes.c
        changes = conn.execute(
            select(borrower_limit_changes).where(c.borrower_id == m["borrower_id"]).order_by(c.id)
        )
        currency = m["currency"]
        history = [
            LimitChange(
                at=_utc(r.at),
                from_limit=Money(Decimal(r.from_limit), r.currency),
                to_limit=Money(Decimal(r.to_limit), r.currency),
                cause=LimitCause(r.cause),
                actor_id=r.actor_id,
                reason=r.reason,
            )
            for r in changes
        ]
        manual = m["manual_limit"]
        return BorrowerLimit(
            borrower_id=m["borrower_id"],
            level=m["level"],
            frozen=m["frozen"],
            manual_limit=None if manual is None else Money(Decimal(manual), currency),
            history=history,
            updated_at=_utc(m["updated_at"]),
            version=m["version"],
        )

    def add(self, record: BorrowerLimit) -> None:
        if record.borrower_id in self.staged:
            raise Conflict(f"limit of {record.borrower_id} already staged")
        self.staged[record.borrower_id] = (record, None)

    def update(self, record: BorrowerLimit) -> None:
        expected = self.staged.get(record.borrower_id, (record, record.version))[1]
        self.staged[record.borrower_id] = (record, expected)

    def flush(self, connection: Connection) -> None:
        for borrower_id, (record, expected) in self.staged.items():
            manual = record.manual_limit
            values = {
                "level": record.level,
                "frozen": record.frozen,
                "manual_limit": None if manual is None else manual.amount,
                "currency": "UGX" if manual is None else manual.currency,
                "updated_at": record.updated_at,
            }
            if expected is None:
                connection.execute(
                    insert(borrower_limits).values(borrower_id=borrower_id, version=1, **values)
                )
            else:
                result = connection.execute(
                    update(borrower_limits)
                    .where(
                        borrower_limits.c.borrower_id == borrower_id,
                        borrower_limits.c.version == expected,
                    )
                    .values(version=expected + 1, **values)
                )
                if result.rowcount != 1:
                    raise Conflict(f"limit of {borrower_id} was modified concurrently")
            unsaved = record.take_unsaved()
            if unsaved:
                connection.execute(
                    insert(borrower_limit_changes),
                    [
                        {
                            "borrower_id": borrower_id,
                            "at": change.at,
                            "from_limit": change.from_limit.amount,
                            "to_limit": change.to_limit.amount,
                            "currency": change.to_limit.currency,
                            "cause": change.cause.value,
                            "actor_id": change.actor_id,
                            "reason": change.reason,
                        }
                        for change in unsaved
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


class _Outbox:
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
        self.policies = _Policies(self._session)
        self.limits = _Limits(self._session)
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
            self.policies.flush(connection)
            self.limits.flush(connection)
            self.idempotency.flush(connection)
            self.outbox.flush(connection)
            connection.commit()
        except IntegrityError as error:
            connection.rollback()
            self._discard()
            if getattr(error.orig, "sqlstate", None) == UNIQUE_VIOLATION:
                raise Conflict("conflicting write to credit storage") from error
            raise
        except BaseException:
            connection.rollback()
            self._discard()
            raise
        if self.policies.staged is not None:
            self.policies.staged[0].version += 1
        for record, _ in self.limits.staged.values():
            record.version += 1
        self._discard()

    def _discard(self) -> None:
        self.policies.staged = None
        self.limits.staged.clear()
        self.idempotency.staged.clear()
        self.outbox.staged.clear()
