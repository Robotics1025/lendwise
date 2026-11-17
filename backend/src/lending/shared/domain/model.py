"""Building blocks shared by every bounded context's domain layer."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime


class DomainError(Exception):
    """A business rule was violated.

    `field` names the request field at fault (a dotted path such as `profile.district`) when
    the rule knows it; the HTTP layer then lists it under `fields` (ADR 0022).
    """

    def __init__(self, *args: object, field: str | None = None) -> None:
        super().__init__(*args)
        self.field = field


class StateConflict(DomainError):
    """The operation is not allowed in the aggregate's current lifecycle state."""


def require_utc(value: datetime, name: str) -> datetime:
    """Reject naive datetimes and normalise aware ones to UTC."""
    if value.tzinfo is None or value.utcoffset() is None:
        raise DomainError(f"{name} must be timezone-aware")
    return value.astimezone(UTC)


@dataclass(frozen=True, kw_only=True)
class DomainEvent:
    """A completed business fact. Subclasses are named in the past tense."""

    occurred_at: datetime

    @property
    def event_type(self) -> str:
        return type(self).__name__


class AggregateRoot:
    """Collects events raised by state changes until the application layer pulls them."""

    def __init__(self) -> None:
        self._pending_events: list[DomainEvent] = []

    def _record(self, event: DomainEvent) -> None:
        self._pending_events.append(event)

    def pull_events(self) -> list[DomainEvent]:
        events, self._pending_events = self._pending_events, []
        return events
