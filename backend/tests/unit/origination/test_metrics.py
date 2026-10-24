"""Metric arithmetic for GET /v1/origination/metrics (plan Task B6)."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

import pytest

from lending.origination.application.queries import DecisionFact, compute_metrics, percentile

NOW = datetime(2026, 10, 24, 12, 0, tzinfo=UTC)


@pytest.mark.parametrize(
    ("values", "p", "expected"),
    [
        ([2, 4, 30], "0.5", "4"),
        ([2, 4, 30], "0.9", "24.8"),
        ([5], "0.9", "5"),
        ([1, 2, 3, 4], "0.5", "2.5"),
    ],
)
def test_percentile_interpolates_between_closest_ranks(
    values: list[int], p: str, expected: str
) -> None:
    assert percentile([Decimal(v) for v in values], Decimal(p)) == Decimal(expected)


def test_decisions_older_than_30_days_are_ignored() -> None:
    def decided(days_ago: int, outcome: str) -> DecisionFact:
        at = NOW - timedelta(days=days_ago)
        return DecisionFact(at - timedelta(hours=10), at, outcome)

    metrics = compute_metrics(
        now=NOW,
        timezone=ZoneInfo("Africa/Kampala"),
        open_sla_deadlines=[NOW - timedelta(seconds=1), NOW, NOW + timedelta(hours=1)],
        decisions=[decided(1, "approve"), decided(29, "reject"), decided(31, "approve")],
        submissions=[NOW, NOW - timedelta(days=31)],
    )

    assert metrics.approval_rate_30d == "50.0"
    assert metrics.median_hours_to_decision_30d == "10.0"
    assert (metrics.open_applications, metrics.sla_breaches) == (3, 1)
    assert sum(day.count for day in metrics.submitted_per_day) == 1
    assert metrics.submitted_per_day[-1].date == "2026-10-24"
