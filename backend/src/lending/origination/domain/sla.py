"""Business-hour deadlines for the review SLA (spec §11a.8). Hours and calendar are config.

Business days are Monday to Friday between `day_start` and `day_end` in the calendar's time
zone. Public holidays are not modelled yet. Results are returned in UTC.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta, tzinfo

from lending.shared.domain.model import DomainError, require_utc

WORKDAYS = frozenset(range(5))  # Monday..Friday


@dataclass(frozen=True, slots=True)
class BusinessCalendar:
    timezone: tzinfo
    day_start: time
    day_end: time

    def __post_init__(self) -> None:
        if self.day_start >= self.day_end:
            raise DomainError("business day must start before it ends")


def business_deadline(start: datetime, hours: int, calendar: BusinessCalendar) -> datetime:
    """The instant `hours` business hours after `start`."""
    if isinstance(hours, bool) or not isinstance(hours, int) or hours < 0:
        raise DomainError("SLA hours must be a non-negative whole number")
    current = require_utc(start, "start").astimezone(calendar.timezone)
    remaining = timedelta(hours=hours)
    while True:
        day = current.date()
        opening = datetime.combine(day, calendar.day_start, calendar.timezone)
        closing = datetime.combine(day, calendar.day_end, calendar.timezone)
        if day.weekday() in WORKDAYS and current < closing:
            current = max(current, opening)
            if remaining <= closing - current:
                return (current + remaining).astimezone(UTC)
            remaining -= closing - current
        current = datetime.combine(day + timedelta(days=1), calendar.day_start, calendar.timezone)
