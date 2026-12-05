"""Where credit bureau checks are kept (ADR 0030): in memory for tests and development, a
table in the origination schema for real use. Each check is a new row; the newest is shown."""

from __future__ import annotations

import threading
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    Engine,
    ForeignKey,
    Index,
    Integer,
    Table,
    Text,
    insert,
    select,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID

from lending.origination.domain.credit_check import BureauScore, CheckStatus, CreditCheck
from lending.origination.infrastructure.postgres import metadata

# On the origination metadata, so the schema-drift test compares it with migration 0024.
credit_checks = Table(
    "credit_checks",
    metadata,
    Column("id", PG_UUID(as_uuid=True), primary_key=True),
    Column(
        "application_id",
        PG_UUID(as_uuid=True),
        ForeignKey("origination.loan_applications.id"),
        nullable=False,
    ),
    Column("checked_at", DateTime(timezone=True), nullable=False),
    Column("status", Text, nullable=False),
    Column("provider", Text, nullable=False),
    Column("reference", Text),
    Column("scores", JSONB, nullable=False),
    Column("open_loans", Integer),
    Column("worst_days_in_arrears", Integer),
    Column("note", Text),
    CheckConstraint(
        "status IN ('scored', 'no_file', 'unavailable')", name="ck_credit_checks_status"
    ),
)
Index(
    "ix_credit_checks_application_checked",
    credit_checks.c.application_id,
    credit_checks.c.checked_at.desc(),
)


def _dec(value: Decimal | None) -> str | None:
    return None if value is None else f"{value:f}"


def _score_json(s: BureauScore) -> dict[str, Any]:
    return {
        "source": s.source,
        "score": _dec(s.score),
        "band": s.band,
        "rating": s.rating,
        "default_probability_percent": _dec(s.default_probability_percent),
        "period": s.period,
        "no_file": s.no_file,
        "note": s.note,
    }


def _score_of(d: dict[str, Any]) -> BureauScore:
    def dec(v: object) -> Decimal | None:
        return None if v is None else Decimal(str(v))

    return BureauScore(
        source=str(d["source"]),
        score=dec(d.get("score")),
        band=d.get("band"),
        rating=d.get("rating"),
        default_probability_percent=dec(d.get("default_probability_percent")),
        period=d.get("period"),
        no_file=bool(d.get("no_file")),
        note=d.get("note"),
    )


class InMemoryCreditCheckStore:
    def __init__(self) -> None:
        self._checks: dict[UUID, CreditCheck] = {}
        self._lock = threading.Lock()

    def save(self, check: CreditCheck) -> None:
        with self._lock:
            self._checks[check.application_id] = check

    def latest(self, application_id: UUID) -> CreditCheck | None:
        with self._lock:
            return self._checks.get(application_id)

    def latest_for(self, application_ids: list[UUID]) -> dict[UUID, CreditCheck]:
        with self._lock:
            return {i: self._checks[i] for i in application_ids if i in self._checks}


class PostgresCreditCheckStore:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def save(self, check: CreditCheck) -> None:
        with self._engine.begin() as conn:
            conn.execute(
                insert(credit_checks).values(
                    id=uuid4(),
                    application_id=check.application_id,
                    checked_at=check.checked_at,
                    status=check.status.value,
                    provider=check.provider,
                    reference=check.reference,
                    scores=[_score_json(s) for s in check.scores],
                    open_loans=check.open_loans,
                    worst_days_in_arrears=check.worst_days_in_arrears,
                    note=check.note,
                )
            )

    def latest(self, application_id: UUID) -> CreditCheck | None:
        return self.latest_for([application_id]).get(application_id)

    def latest_for(self, application_ids: list[UUID]) -> dict[UUID, CreditCheck]:
        if not application_ids:
            return {}
        query = (
            select(credit_checks)
            .where(credit_checks.c.application_id.in_(application_ids))
            .order_by(credit_checks.c.application_id, credit_checks.c.checked_at.desc())
        )
        with self._engine.connect() as conn:
            all_rows = conn.execute(query).mappings().all()
        newest: dict[UUID, Any] = {}
        for row in all_rows:  # newest first within each application
            newest.setdefault(row["application_id"], row)
        rows = list(newest.values())
        return {
            row["application_id"]: CreditCheck(
                application_id=row["application_id"],
                checked_at=row["checked_at"],
                status=CheckStatus(row["status"]),
                provider=row["provider"],
                reference=row["reference"],
                scores=tuple(_score_of(d) for d in row["scores"]),
                open_loans=row["open_loans"],
                worst_days_in_arrears=row["worst_days_in_arrears"],
                note=row["note"],
            )
            for row in rows
        }
