"""Business dates are Kampala calendar dates, not UTC dates (East Africa Time, UTC+3)."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta, timezone

import pytest

from lending.shared.domain.calendar import KAMPALA, kampala_date


def test_kampala_is_three_hours_ahead_of_utc_with_no_daylight_saving() -> None:
    for month in (1, 7):
        at = datetime(2026, month, 1, 12, tzinfo=UTC)
        assert at.astimezone(KAMPALA).utcoffset() == timedelta(hours=3)


@pytest.mark.parametrize(
    ("utc", "expected"),
    [
        (datetime(2026, 11, 30, 20, 59, tzinfo=UTC), date(2026, 11, 30)),  # 23:59 EAT
        (datetime(2026, 11, 30, 21, 0, tzinfo=UTC), date(2026, 12, 1)),  # 00:00 EAT
        (datetime(2026, 11, 30, 23, 30, tzinfo=UTC), date(2026, 12, 1)),  # 02:30 EAT
        (datetime(2026, 12, 1, 0, 0, tzinfo=UTC), date(2026, 12, 1)),  # 03:00 EAT
    ],
)
def test_the_kampala_date_turns_over_at_midnight_in_kampala(utc: datetime, expected: date) -> None:
    assert kampala_date(utc) == expected


def test_other_offsets_are_converted_first() -> None:
    lagos = timezone(timedelta(hours=1))
    assert kampala_date(datetime(2026, 11, 30, 22, 0, tzinfo=lagos)) == date(2026, 12, 1)


def test_a_naive_datetime_is_refused() -> None:
    with pytest.raises(ValueError, match="timezone-aware"):
        kampala_date(datetime(2026, 11, 30, 22, 0))  # noqa: DTZ001
