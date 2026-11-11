from __future__ import annotations

import pytest

from lending.servicing.application.staff_views import bucket_of, mask_msisdn


@pytest.mark.parametrize(
    ("days", "bucket"),
    [(0, None), (1, "1-7"), (7, "1-7"), (8, "8-30"), (30, "8-30"), (31, "31+"), (400, "31+")],
)
def test_days_overdue_fall_in_one_bucket(days: int, bucket: str | None) -> None:
    assert bucket_of(days) == bucket


def test_numbers_show_only_their_last_three_digits() -> None:
    assert mask_msisdn("256772123456") == "*********456"
    assert mask_msisdn("12") == "12"
