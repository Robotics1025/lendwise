"""Business calendar dates for Uganda.

Timestamps are stored in UTC, but due dates, overdue days and ages are Kampala calendar dates:
between 00:00 and 03:00 East Africa Time the UTC date is still yesterday. Uganda has used UTC+3
with no daylight saving for decades, so a fixed offset is exact and needs no tz database.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

KAMPALA = timezone(timedelta(hours=3), "EAT")


def kampala_date(at: datetime) -> date:
    """The calendar date in Kampala at the instant `at` (which must be timezone-aware)."""
    if at.tzinfo is None or at.utcoffset() is None:
        raise ValueError("kampala_date needs a timezone-aware datetime")
    return at.astimezone(KAMPALA).date()
