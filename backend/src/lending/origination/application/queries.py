"""Read-side contracts: list filters and keyset cursors (Task B5), activity and metrics (B6).

Lists are ordered newest first by `submitted_at`, ties broken by `id` (both descending). A cursor
is the base64url of `"<submitted_at ISO 8601>|<id>"` of the last item on the previous page, so
paging stays stable when many applications share a timestamp.
"""

from __future__ import annotations

import base64
import binascii
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta, tzinfo
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID

from lending.origination.application.views import ActivityItemView, DayCount, MetricsView
from lending.shared.application.errors import InvalidRequest

MAX_LIMIT = 100


@dataclass(frozen=True, slots=True)
class ApplicationFilter:
    borrower_id: str | None = None
    statuses: tuple[str, ...] = ()  # any of these; empty means all
    assignee_id: str | None = None


@dataclass(frozen=True, slots=True, order=True)
class Position:
    """Where a page ends, in list order."""

    submitted_at: datetime
    id: UUID


def encode_cursor(position: Position) -> str:
    raw = f"{position.submitted_at.isoformat()}|{position.id}"
    return base64.urlsafe_b64encode(raw.encode()).decode()


def decode_cursor(cursor: str) -> Position:
    try:
        raw = base64.urlsafe_b64decode(cursor.encode("ascii")).decode()
        at, application_id = raw.split("|")
        submitted_at = datetime.fromisoformat(at)
        if submitted_at.utcoffset() is None:
            raise ValueError("naive timestamp")
        return Position(submitted_at, UUID(application_id))
    except (ValueError, UnicodeError, binascii.Error):
        raise InvalidRequest("invalid pagination cursor") from None


def check_limit(limit: int) -> int:
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= MAX_LIMIT:
        raise InvalidRequest(f"limit must be between 1 and {MAX_LIMIT}")
    return limit


# --- Activity ------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class RecordedEvent:
    """An outbox entry for one application, as stored (JSON payload)."""

    event_type: str
    occurred_at: datetime
    payload: Mapping[str, Any]


def _amount(money: Mapping[str, str]) -> str:
    return f"{money['currency']} {Decimal(money['amount']):,}"


def _term(payload: Mapping[str, Any]) -> str:
    """ "6 months" or "14 days"; events recorded before ADR 0007 carry `term_months`."""
    if "term" in payload:
        term, unit = payload["term"], payload["term_unit"]
    else:
        term, unit = payload["term_months"], "month"
    return f"{term} {unit}{'' if term == 1 else 's'}"


def _codes(payload: Mapping[str, Any]) -> str:
    codes = payload.get("reason_codes") or []
    return f" ({', '.join(codes)})" if codes else ""


def activity_item(event: RecordedEvent) -> ActivityItemView:
    """Staff-facing summary of one event. Payloads never contain the internal note."""
    p = event.payload
    actor: str | None
    match event.event_type:
        case "ApplicationSubmitted":
            actor = p["borrower_id"]
            summary = f"Submitted by {actor}: {_amount(p['amount'])} over {_term(p)}"
        case "ApplicationAssigned":
            actor = p["assigned_by"]
            summary = f"Assigned to {p['assignee_id']} by {actor}"
            if p.get("previous_assignee_id"):
                summary += f" (was {p['previous_assignee_id']})"
        case "LoanApproved":
            actor = p["actor_id"]
            summary = f"Approved by {actor}{_codes(p)}"
        case "ApplicationRejected":
            actor = p["actor_id"]
            summary = f"Rejected by {actor}{_codes(p)}"
        case "OfferAccepted":
            actor = p["borrower_id"]
            summary = f"Offer accepted by {actor}"
        case "OfferExpired":
            actor = None
            summary = "Offer expired"
        case _:
            actor = p.get("actor_id")
            summary = event.event_type
    return ActivityItemView(
        event_type=event.event_type,
        occurred_at=event.occurred_at.isoformat(),
        actor_id=actor,
        summary=summary,
    )


# --- Metrics -------------------------------------------------------------------------------

METRICS_WINDOW_DAYS = 30
_ONE_DP = Decimal("0.1")


@dataclass(frozen=True, slots=True)
class DecisionFact:
    submitted_at: datetime
    decided_at: datetime
    outcome: str  # "approve" or "reject"


def percentile(sorted_values: Sequence[Decimal], p: Decimal) -> Decimal:
    """Linear interpolation between closest ranks (rank = p * (n - 1))."""
    rank = p * (len(sorted_values) - 1)
    low = int(rank)
    high = min(low + 1, len(sorted_values) - 1)
    return sorted_values[low] + (sorted_values[high] - sorted_values[low]) * (rank - low)


def compute_metrics(
    *,
    now: datetime,
    timezone: tzinfo,
    open_sla_deadlines: Sequence[datetime],
    decisions: Sequence[DecisionFact],
    submissions: Sequence[datetime],
) -> MetricsView:
    """Origination metrics over the trailing 30 days.

    - approval_rate_30d: approvals / decisions decided in the window, as a percentage, 1 dp.
    - hours to decision: submission to decision, median and p90, 1 dp; null without decisions.
    - submitted_per_day: 30 local calendar days ending today, oldest first, zero-filled.
    """
    since = now - timedelta(days=METRICS_WINDOW_DAYS)
    recent = [d for d in decisions if since < d.decided_at <= now]
    hours = sorted(
        Decimal(int((d.decided_at - d.submitted_at).total_seconds())) / 3600 for d in recent
    )

    def one_dp(value: Decimal) -> str:
        return str(value.quantize(_ONE_DP, rounding=ROUND_HALF_UP))

    today = now.astimezone(timezone).date()
    days: list[date] = [today - timedelta(days=n) for n in range(METRICS_WINDOW_DAYS - 1, -1, -1)]
    counts = dict.fromkeys(days, 0)
    for submitted_at in submissions:
        day = submitted_at.astimezone(timezone).date()
        if day in counts:
            counts[day] += 1
    approvals = sum(d.outcome == "approve" for d in recent)
    return MetricsView(
        open_applications=len(open_sla_deadlines),
        sla_breaches=sum(due < now for due in open_sla_deadlines),
        approval_rate_30d=one_dp(Decimal(approvals) * 100 / len(recent)) if recent else None,
        median_hours_to_decision_30d=one_dp(percentile(hours, Decimal("0.5"))) if hours else None,
        p90_hours_to_decision_30d=one_dp(percentile(hours, Decimal("0.9"))) if hours else None,
        submitted_per_day=tuple(DayCount(day.isoformat(), counts[day]) for day in days),
    )
