"""Where collections follow-ups are kept (ADR 0031): in memory for tests and development, two
tables in the servicing schema for real use. Follow-ups are append-only; the assignment table
holds one row per loan, replaced when someone else takes it."""

from __future__ import annotations

import threading
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Engine,
    Index,
    Numeric,
    Table,
    Text,
    delete,
    insert,
    select,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID

from lending.servicing.domain.follow_up import (
    Assignment,
    Channel,
    FollowUp,
    Outcome,
    Promise,
    Reason,
)
from lending.servicing.infrastructure.postgres import metadata
from lending.shared.domain.money import Money

# On the servicing metadata, so the schema-drift test compares them with migration 0025.
follow_ups = Table(
    "follow_ups",
    metadata,
    Column("id", PG_UUID(as_uuid=True), primary_key=True),
    Column("loan_id", PG_UUID(as_uuid=True), nullable=False),
    Column("author_id", Text, nullable=False),
    Column("author_name", Text),
    Column("at", DateTime(timezone=True), nullable=False),
    Column("channel", Text, nullable=False),
    Column("outcome", Text),
    Column("reason", Text),
    Column("note", Text, nullable=False),
    Column("promise_amount", Numeric(18, 2)),
    Column("promise_currency", Text),
    Column("promise_by", Date),
    CheckConstraint("channel IN ('call', 'sms', 'visit', 'note')", name="ck_follow_ups_channel"),
)
Index("ix_follow_ups_loan_at", follow_ups.c.loan_id, follow_ups.c.at.desc())

loan_assignments = Table(
    "loan_assignments",
    metadata,
    Column("loan_id", PG_UUID(as_uuid=True), primary_key=True),
    Column("staff_id", Text, nullable=False),
    Column("staff_name", Text),
    Column("assigned_by", Text, nullable=False),
    Column("assigned_at", DateTime(timezone=True), nullable=False),
)


def _row(f: FollowUp) -> dict[str, Any]:
    return {
        "id": f.id,
        "loan_id": f.loan_id,
        "author_id": f.author_id,
        "author_name": f.author_name,
        "at": f.at,
        "channel": f.channel.value,
        "outcome": f.outcome.value if f.outcome else None,
        "reason": f.reason.value if f.reason else None,
        "note": f.note,
        "promise_amount": f.promise.amount.amount if f.promise else None,
        "promise_currency": f.promise.amount.currency if f.promise else None,
        "promise_by": f.promise.by if f.promise else None,
    }


def _of(r: Any) -> FollowUp:
    promise = None
    if r.promise_amount is not None:
        by: date = r.promise_by
        promise = Promise(Money.of(Decimal(r.promise_amount), r.promise_currency), by)
    return FollowUp(
        id=r.id,
        loan_id=r.loan_id,
        author_id=r.author_id,
        author_name=r.author_name,
        at=r.at,
        channel=Channel(r.channel),
        outcome=Outcome(r.outcome) if r.outcome else None,
        reason=Reason(r.reason) if r.reason else None,
        note=r.note,
        promise=promise,
    )


def _newest(items: list[FollowUp]) -> dict[UUID, FollowUp]:
    out: dict[UUID, FollowUp] = {}
    for f in sorted(items, key=lambda f: f.at):
        out[f.loan_id] = f
    return out


class InMemoryFollowUpStore:
    def __init__(self) -> None:
        self._items: list[FollowUp] = []
        self._assigned: dict[UUID, Assignment] = {}
        self._lock = threading.Lock()

    def add(self, follow_up: FollowUp) -> None:
        with self._lock:
            self._items.append(follow_up)

    def for_loan(self, loan_id: UUID) -> list[FollowUp]:
        with self._lock:
            found = [f for f in self._items if f.loan_id == loan_id]
        return sorted(found, key=lambda f: f.at, reverse=True)

    def latest_for(self, loan_ids: list[UUID]) -> dict[UUID, FollowUp]:
        wanted = set(loan_ids)
        with self._lock:
            return _newest([f for f in self._items if f.loan_id in wanted])

    def latest_promise_for(self, loan_ids: list[UUID]) -> dict[UUID, FollowUp]:
        wanted = set(loan_ids)
        with self._lock:
            return _newest([f for f in self._items if f.loan_id in wanted and f.promise])

    def assign(self, assignment: Assignment) -> None:
        with self._lock:
            if assignment.staff_id is None:
                self._assigned.pop(assignment.loan_id, None)
            else:
                self._assigned[assignment.loan_id] = assignment

    def assignments(self, loan_ids: list[UUID]) -> dict[UUID, Assignment]:
        with self._lock:
            return {i: self._assigned[i] for i in loan_ids if i in self._assigned}


class PostgresFollowUpStore:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def add(self, follow_up: FollowUp) -> None:
        with self._engine.begin() as conn:
            conn.execute(insert(follow_ups).values(**_row(follow_up)))

    def for_loan(self, loan_id: UUID) -> list[FollowUp]:
        q = (
            select(follow_ups)
            .where(follow_ups.c.loan_id == loan_id)
            .order_by(follow_ups.c.at.desc())
        )
        with self._engine.connect() as conn:
            return [_of(r) for r in conn.execute(q)]

    def _for(self, loan_ids: list[UUID], promises_only: bool) -> dict[UUID, FollowUp]:
        if not loan_ids:
            return {}
        q = select(follow_ups).where(follow_ups.c.loan_id.in_(loan_ids))
        if promises_only:
            q = q.where(follow_ups.c.promise_amount.is_not(None))
        with self._engine.connect() as conn:
            return _newest([_of(r) for r in conn.execute(q)])

    def latest_for(self, loan_ids: list[UUID]) -> dict[UUID, FollowUp]:
        return self._for(loan_ids, promises_only=False)

    def latest_promise_for(self, loan_ids: list[UUID]) -> dict[UUID, FollowUp]:
        return self._for(loan_ids, promises_only=True)

    def assign(self, assignment: Assignment) -> None:
        with self._engine.begin() as conn:
            conn.execute(
                delete(loan_assignments).where(loan_assignments.c.loan_id == assignment.loan_id)
            )
            if assignment.staff_id is not None:
                conn.execute(
                    insert(loan_assignments).values(
                        loan_id=assignment.loan_id,
                        staff_id=assignment.staff_id,
                        staff_name=assignment.staff_name,
                        assigned_by=assignment.by,
                        assigned_at=assignment.at,
                    )
                )

    def assignments(self, loan_ids: list[UUID]) -> dict[UUID, Assignment]:
        if not loan_ids:
            return {}
        q = select(loan_assignments).where(loan_assignments.c.loan_id.in_(loan_ids))
        with self._engine.connect() as conn:
            return {
                r.loan_id: Assignment(
                    loan_id=r.loan_id,
                    staff_id=r.staff_id,
                    staff_name=r.staff_name,
                    by=r.assigned_by,
                    at=r.assigned_at,
                )
                for r in conn.execute(q)
            }
