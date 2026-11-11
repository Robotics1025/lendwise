"""Reading a context's outbox from outside it (ADR 0003, ADR 0012).

Each context that publishes events offers an `OutboxFeed` over its own outbox: read-only, in
commit-ish order. Consumers keep their own cursor (a `position`), so the publishing context never
records who read what. Delivery is at-least-once: a consumer must handle an entry it has seen.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Protocol


@dataclass(frozen=True, slots=True)
class OutboxRecord:
    position: int  # increasing within one outbox; not necessarily gap-free
    event_id: str  # unique within the source outbox
    event_type: str  # the event class name, e.g. "LoanActivated"
    occurred_at: datetime
    payload: Mapping[str, Any]  # the event's fields as JSON (Money as {amount, currency})


class OutboxFeed(Protocol):
    def after(self, position: int, limit: int) -> list[OutboxRecord]:
        """Entries with a position greater than `position`, oldest first."""
        ...
