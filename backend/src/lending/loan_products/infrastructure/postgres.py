"""PostgreSQL adapters for the loan products context (schema `loan_products`, migration 0009).

Same guarantees as the in-memory adapter (ADR 0003): one transaction per unit of work, writes
flushed at commit, stale writes rejected by optimistic concurrency on `products.version`,
duplicate keys surfaced as `Conflict`, and product changes, outbox entries and idempotency
records committed together. Maker-checker state (authors, approver, approval reference,
retirement) is stored per version, and the database re-checks it.

The schema is owned by the Alembic migrations in `backend/migrations/`; these table definitions
must match them (a drift test checks it).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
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
    ForeignKeyConstraint,
    Identity,
    Index,
    Integer,
    MetaData,
    PrimaryKeyConstraint,
    RowMapping,
    String,
    Table,
    Text,
    delete,
    func,
    insert,
    select,
    text,
    update,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError

from lending.loan_products.domain.loan_product import (
    Approval,
    LoanProduct,
    ProductVersion,
    Retirement,
    VersionStatus,
)
from lending.loan_products.domain.terms import (
    Fee,
    FeeKind,
    InterestBasis,
    RepaymentStyle,
    TermUnit,
    VersionTerms,
)
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord
from lending.shared.domain.model import DomainEvent
from lending.shared.domain.money import Money

SCHEMA = "loan_products"
UNIQUE_VIOLATION = "23505"

metadata = MetaData(schema=SCHEMA)

_STATUSES = ", ".join(f"'{s.value}'" for s in VersionStatus)

products = Table(
    "products",
    metadata,
    Column("id", Text, primary_key=True),
    # Optimistic concurrency token for the whole aggregate.
    Column("version", Integer, nullable=False),
    CheckConstraint("id ~ '^[a-z0-9][a-z0-9-]{0,63}$'", name="ck_products_id_format"),
    CheckConstraint("version > 0", name="ck_products_version_positive"),
)

product_versions = Table(
    "product_versions",
    metadata,
    Column("product_id", Text, nullable=False),
    Column("number", Integer, nullable=False),
    Column("terms", JSONB, nullable=False),
    Column("status", String(16), nullable=False),
    Column("drafted_by", Text, nullable=False),
    Column("drafted_at", DateTime(timezone=True), nullable=False),
    # Everyone who drafted or edited the version; none of them may approve it.
    Column("authors", ARRAY(Text), nullable=False),
    Column("last_edited_at", DateTime(timezone=True), nullable=False),
    Column("approver_id", Text, nullable=True),
    Column("approval_reference", Text, nullable=True),
    Column("approved_at", DateTime(timezone=True), nullable=True),
    Column("retired_by", Text, nullable=True),
    Column("retirement_reason", Text, nullable=True),
    Column("retired_at", DateTime(timezone=True), nullable=True),
    Column("open_for_applications", Boolean, nullable=False),
    PrimaryKeyConstraint("product_id", "number", name="pk_product_versions"),
    ForeignKeyConstraint(
        ["product_id"], ["loan_products.products.id"], name="fk_product_versions_product"
    ),
    CheckConstraint("number > 0", name="ck_product_versions_number_positive"),
    CheckConstraint(f"status IN ({_STATUSES})", name="ck_product_versions_status"),
    CheckConstraint(
        "(status = 'draft') = (approver_id IS NULL)"
        " AND (approver_id IS NULL) = (approval_reference IS NULL)"
        " AND (approver_id IS NULL) = (approved_at IS NULL)"
        " AND (status = 'retired') = (retired_at IS NOT NULL)"
        " AND (retired_at IS NULL) = (retired_by IS NULL)"
        " AND (retired_at IS NULL) = (retirement_reason IS NULL)"
        " AND (NOT open_for_applications OR status = 'published')",
        name="ck_product_versions_lifecycle",
    ),
    CheckConstraint(
        "drafted_by = ANY(authors) AND (approver_id IS NULL OR NOT (approver_id = ANY(authors)))",
        name="ck_product_versions_maker_checker",
    ),
    Index(
        "ux_product_versions_one_draft",
        "product_id",
        unique=True,
        postgresql_where=text("status = 'draft'"),
    ),
    Index(
        "ux_product_versions_one_open",
        "product_id",
        unique=True,
        postgresql_where=text("open_for_applications"),
    ),
)

outbox = Table(
    "outbox",
    metadata,
    Column("id", BigInteger, Identity(always=True), primary_key=True),
    Column("event_id", PG_UUID(as_uuid=True), nullable=False, unique=True),
    Column("event_type", Text, nullable=False),
    Column("aggregate_id", Text, nullable=False),
    Column("payload", JSONB, nullable=False),
    Column("occurred_at", DateTime(timezone=True), nullable=False),
    Column("recorded_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
    Column("published_at", DateTime(timezone=True), nullable=True),
    Index(
        "ix_loan_products_outbox_unpublished", "id", postgresql_where=text("published_at IS NULL")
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
    PrimaryKeyConstraint("scope", "key", name="pk_loan_products_idempotency_keys"),
)


# --- Mapping -------------------------------------------------------------------------------


def _utc(value: datetime) -> datetime:
    return value.astimezone(UTC)


def _money_json(value: Money) -> dict[str, str]:
    return {"amount": f"{value.amount:f}", "currency": value.currency}


def _money_from(data: Mapping[str, str]) -> Money:
    return Money(Decimal(data["amount"]), data["currency"])


def terms_json(terms: VersionTerms) -> dict[str, Any]:
    """Terms as JSON with every amount and rate as an exact decimal string."""
    return {
        "currency": terms.currency,
        "min_amount": _money_json(terms.min_amount),
        "max_amount": _money_json(terms.max_amount),
        "term_unit": terms.term_unit.value,
        "allowed_terms": list(terms.allowed_terms),
        "repayment_style": terms.repayment_style.value,
        "monthly_interest_rate": f"{terms.monthly_interest_rate:f}",
        "interest_basis": terms.interest_basis.value,
        "fees": [
            {
                "name": fee.name,
                "kind": fee.kind.value,
                "value": _money_json(fee.value)
                if isinstance(fee.value, Money)
                else f"{fee.value:f}",
            }
            for fee in terms.fees
        ],
    }


def terms_from(data: Mapping[str, Any]) -> VersionTerms:
    fees = tuple(
        Fee(
            name=fee["name"],
            kind=FeeKind(fee["kind"]),
            value=_money_from(fee["value"])
            if fee["kind"] == FeeKind.FIXED.value
            else Decimal(fee["value"]),
        )
        for fee in data["fees"]
    )
    return VersionTerms(
        currency=data["currency"],
        min_amount=_money_from(data["min_amount"]),
        max_amount=_money_from(data["max_amount"]),
        term_unit=TermUnit(data["term_unit"]),
        allowed_terms=tuple(int(t) for t in data["allowed_terms"]),
        repayment_style=RepaymentStyle(data["repayment_style"]),
        monthly_interest_rate=Decimal(data["monthly_interest_rate"]),
        interest_basis=InterestBasis(data["interest_basis"]),
        fees=fees,
    )


def _version_from(m: RowMapping) -> ProductVersion:
    approval = (
        None
        if m["approver_id"] is None
        else Approval(
            approver_id=m["approver_id"],
            reference=m["approval_reference"],
            approved_at=_utc(m["approved_at"]),
        )
    )
    retirement = (
        None
        if m["retired_at"] is None
        else Retirement(
            actor_id=m["retired_by"],
            reason=m["retirement_reason"],
            retired_at=_utc(m["retired_at"]),
        )
    )
    return ProductVersion(
        number=m["number"],
        terms=terms_from(m["terms"]),
        status=VersionStatus(m["status"]),
        drafted_by=m["drafted_by"],
        drafted_at=_utc(m["drafted_at"]),
        authors=frozenset(m["authors"]),
        last_edited_at=_utc(m["last_edited_at"]),
        approval=approval,
        retirement=retirement,
        open_for_applications=m["open_for_applications"],
    )


def _version_row(product_id: str, v: ProductVersion) -> dict[str, Any]:
    return {
        "product_id": product_id,
        "number": v.number,
        "terms": terms_json(v.terms),
        "status": v.status.value,
        "drafted_by": v.drafted_by,
        "drafted_at": v.drafted_at,
        "authors": sorted(v.authors),
        "last_edited_at": v.last_edited_at,
        "approver_id": None if v.approval is None else v.approval.approver_id,
        "approval_reference": None if v.approval is None else v.approval.reference,
        "approved_at": None if v.approval is None else v.approval.approved_at,
        "retired_by": None if v.retirement is None else v.retirement.actor_id,
        "retirement_reason": None if v.retirement is None else v.retirement.reason,
        "retired_at": None if v.retirement is None else v.retirement.retired_at,
        "open_for_applications": v.open_for_applications,
    }


def _json(value: object) -> Any:
    if value is None or isinstance(value, bool | int | str):
        return value
    if isinstance(value, VersionTerms):
        return terms_json(value)
    if isinstance(value, Money):
        return _money_json(value)
    if isinstance(value, Decimal):
        return f"{value:f}"
    if isinstance(value, datetime):
        return _utc(value).isoformat()
    raise TypeError(f"cannot serialise {type(value).__name__}")


def _outbox_row(event: DomainEvent) -> dict[str, Any]:
    return {
        "event_id": uuid4(),
        "event_type": event.event_type,
        "aggregate_id": str(getattr(event, "product_id", "")),
        "payload": {k: _json(v) for k, v in vars(event).items()},
        "occurred_at": event.occurred_at,
    }


# --- Unit of work --------------------------------------------------------------------------


class PostgresLoanProductStore:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def unit_of_work(self) -> PostgresUnitOfWork:
        return PostgresUnitOfWork(self.engine)


class _Session:
    def __init__(self) -> None:
        self.connection: Connection | None = None

    def get(self) -> Connection:
        if self.connection is None:
            raise RuntimeError("unit of work used outside its `with` block")
        return self.connection


class _Products:
    def __init__(self, session: _Session) -> None:
        self._session = session
        # product id -> (product, version it was read at; None for a new product)
        self.staged: dict[str, tuple[LoanProduct, int | None]] = {}

    def get(self, product_id: str) -> LoanProduct | None:
        if product_id in self.staged:
            return self.staged[product_id][0]
        conn = self._session.get()
        row = conn.execute(select(products).where(products.c.id == product_id)).one_or_none()
        return None if row is None else self._load(conn, row._mapping)

    def list_all(self) -> list[LoanProduct]:
        conn = self._session.get()
        rows = conn.execute(select(products).order_by(products.c.id))
        return [
            self.staged[r.id][0] if r.id in self.staged else self._load(conn, r._mapping)
            for r in rows
        ]

    @staticmethod
    def _load(conn: Connection, m: RowMapping) -> LoanProduct:
        c = product_versions.c
        rows = conn.execute(
            select(product_versions).where(c.product_id == m["id"]).order_by(c.number)
        )
        return LoanProduct(
            id=m["id"],
            versions=[_version_from(r._mapping) for r in rows],
            version=m["version"],
        )

    def add(self, product: LoanProduct) -> None:
        if product.id in self.staged:
            raise Conflict(f"product {product.id} already staged")
        self.staged[product.id] = (product, None)

    def update(self, product: LoanProduct) -> None:
        expected = self.staged.get(product.id, (product, product.version))[1]
        self.staged[product.id] = (product, expected)

    def flush(self, connection: Connection) -> None:
        for product_id, (product, expected) in self.staged.items():
            if expected is None:
                connection.execute(insert(products).values(id=product_id, version=1))
            else:
                result = connection.execute(
                    update(products)
                    .where(products.c.id == product_id, products.c.version == expected)
                    .values(version=expected + 1)
                )
                if result.rowcount != 1:
                    raise Conflict(f"product {product_id} was modified concurrently")
            # Rewrite the versions: the aggregate is small, and the partial unique indexes
            # (one draft, one open version) are checked against the final state only.
            connection.execute(
                delete(product_versions).where(product_versions.c.product_id == product_id)
            )
            if product.versions:
                connection.execute(
                    insert(product_versions),
                    [_version_row(product_id, v) for v in product.versions],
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
        self.products = _Products(self._session)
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
            self.products.flush(connection)
            self.idempotency.flush(connection)
            self.outbox.flush(connection)
            connection.commit()
        except IntegrityError as error:
            connection.rollback()
            self._discard()
            if getattr(error.orig, "sqlstate", None) == UNIQUE_VIOLATION:
                raise Conflict("conflicting write to loan product storage") from error
            raise
        except BaseException:
            connection.rollback()
            self._discard()
            raise
        for product, _ in self.products.staged.values():
            product.version += 1
        self._discard()

    def _discard(self) -> None:
        self.products.staged.clear()
        self.idempotency.staged.clear()
        self.outbox.staged.clear()
