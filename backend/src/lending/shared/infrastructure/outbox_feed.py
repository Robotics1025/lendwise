"""Read-only `OutboxFeed` adapters a context binds to its own outbox (ADR 0012).

`InMemoryOutboxFeed` reads a list of committed events (position = index + 1). `PostgresOutboxFeed`
reads a context's outbox table by its identity column; it never writes to it.
"""

from __future__ import annotations

import dataclasses
import threading
from collections.abc import Callable, Mapping, Sequence
from datetime import UTC, date, datetime
from decimal import Decimal
from enum import Enum
from typing import Any
from uuid import UUID

from sqlalchemy import Engine, Table, select

from lending.shared.application.outbox import OutboxRecord
from lending.shared.domain.model import DomainEvent
from lending.shared.domain.money import Money


def event_json(value: object) -> Any:
    """JSON form of an event field, matching what the PostgreSQL outboxes store."""
    if value is None or isinstance(value, bool | int | str):
        return value
    if isinstance(value, Enum):
        return event_json(value.value)
    if isinstance(value, Money):
        return {"amount": f"{value.amount:f}", "currency": value.currency}
    if isinstance(value, Decimal):
        return f"{value:f}"
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, datetime):
        return value.astimezone(UTC).isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, Mapping):
        return {str(k): event_json(v) for k, v in value.items()}
    if isinstance(value, list | tuple | frozenset | set):
        return [event_json(v) for v in value]
    return str(value)


def event_payload(event: DomainEvent) -> dict[str, Any]:
    return {f.name: event_json(getattr(event, f.name)) for f in dataclasses.fields(event)}


class InMemoryOutboxFeed:
    def __init__(
        self,
        events: Callable[[], Sequence[DomainEvent]],
        lock: threading.Lock | threading.RLock | None = None,
    ) -> None:
        self._events = events
        self._lock = lock

    def after(self, position: int, limit: int) -> list[OutboxRecord]:
        if self._lock is not None:
            with self._lock:
                events = list(self._events())
        else:
            events = list(self._events())
        start = max(position, 0)
        return [
            OutboxRecord(
                position=index,
                event_id=f"mem-{index}",
                event_type=event.event_type,
                occurred_at=event.occurred_at,
                payload=event_payload(event),
            )
            for index, event in enumerate(events[start : start + limit], start=start + 1)
        ]


class PostgresOutboxFeed:
    """`table` must have the columns `event_id`, `event_type`, `payload` and `occurred_at`."""

    def __init__(self, engine: Engine, table: Table, position_column: str) -> None:
        self._engine = engine
        self._table = table
        self._position = table.c[position_column]

    def after(self, position: int, limit: int) -> list[OutboxRecord]:
        c = self._table.c
        query = (
            select(
                self._position.label("position"), c.event_id, c.event_type, c.payload, c.occurred_at
            )
            .where(self._position > position)
            .order_by(self._position)
            .limit(limit)
        )
        with self._engine.connect() as connection:
            rows = connection.execute(query).all()
        return [
            OutboxRecord(
                position=int(row.position),
                event_id=str(row.event_id),
                event_type=row.event_type,
                occurred_at=row.occurred_at.astimezone(UTC),
                payload=dict(row.payload),
            )
            for row in rows
        ]
