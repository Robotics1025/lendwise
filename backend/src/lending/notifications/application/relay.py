"""Outbox relay: turn other contexts' events into borrower notifications (ADR 0003, ADR 0012).

Each source context offers a read-only `OutboxFeed`. The relay keeps its own cursor per source
in this context's store, so source contexts never learn who read their events.

At-least-once: an entry is handled before the cursor moves past it, and handling is idempotent
(see `Notifier`), so a crash or a second relay only repeats harmless work.

Outbox positions come from a database sequence, which is taken before the writing transaction
commits; a slow transaction can therefore commit a lower position after a higher one became
visible. The cursor only moves past entries older than `settle` (and never past a younger one),
so such late entries are still read; younger entries are handled now and harmlessly again later.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

from lending.notifications.application.notifier import Notifier
from lending.notifications.application.ports import RelayCursors
from lending.notifications.domain.notification import NotificationKind
from lending.shared.application.outbox import OutboxFeed, OutboxRecord
from lending.shared.application.ports import Clock

log = logging.getLogger(__name__)

K = NotificationKind


@dataclass(frozen=True, slots=True)
class Planned:
    borrower_id: str
    kind: NotificationKind
    params: dict[str, str]


def _money(payload: Mapping[str, Any], name: str) -> tuple[str, str]:
    value = payload.get(name) or {}
    return str(value.get("amount", "0")), str(value.get("currency", "UGX"))


def _with_money(payload: Mapping[str, Any], name: str, key: str = "amount") -> dict[str, str]:
    amount, currency = _money(payload, name)
    return {key: amount, "currency": currency}


def _application(kind: NotificationKind) -> Callable[[Mapping[str, Any]], Planned | None]:
    def plan(p: Mapping[str, Any]) -> Planned:
        params = {"application_id": str(p["application_id"])}
        if kind is K.APPLICATION_RECEIVED:
            params.update(_with_money(p, "amount"))
        if kind is K.LOAN_APPROVED:
            params.update(_with_money(p, "amount"), expires_at=str(p.get("offer_expires_at", "")))
        return Planned(str(p["borrower_id"]), kind, params)

    return plan


def _loan(kind: NotificationKind) -> Callable[[Mapping[str, Any]], Planned | None]:
    def plan(p: Mapping[str, Any]) -> Planned:
        params = {"loan_id": str(p["loan_id"])}
        if kind is K.MONEY_SENT:
            params.update(_with_money(p, "amount_sent"))
        if kind is K.REPAYMENT_RECEIVED:
            params.update(_with_money(p, "amount"))
            params["balance"] = _money(p, "balance")[0]
        return Planned(str(p["borrower_id"]), kind, params)

    return plan


def _limit_changed(p: Mapping[str, Any]) -> Planned | None:
    before, _ = _money(p, "from_limit")
    after, currency = _money(p, "to_limit")
    try:
        increased = Decimal(after) > Decimal(before)
    except InvalidOperation:
        return None
    if not increased or p.get("frozen"):
        return None
    return Planned(str(p["borrower_id"]), K.LIMIT_INCREASED, {"limit": after, "currency": currency})


def _identity(kind: NotificationKind) -> Callable[[Mapping[str, Any]], Planned | None]:
    def plan(p: Mapping[str, Any]) -> Planned:
        params = {}
        if kind is K.IDENTITY_REJECTED and p.get("reason_text"):
            params["reason"] = str(p["reason_text"])
        return Planned(str(p["account_id"]), kind, params)

    return plan


def _referral(p: Mapping[str, Any]) -> Planned:
    return Planned(str(p["referrer_id"]), K.REFERRAL_JOINED, {})


def _support_reply(p: Mapping[str, Any]) -> Planned:
    params = {"ticket_id": str(p["ticket_id"]), "preview": str(p.get("preview", ""))}
    return Planned(str(p["borrower_id"]), K.SUPPORT_REPLY, params)


EVENT_PLANS: dict[tuple[str, str], Callable[[Mapping[str, Any]], Planned | None]] = {
    ("origination", "ApplicationSubmitted"): _application(K.APPLICATION_RECEIVED),
    ("origination", "LoanApproved"): _application(K.LOAN_APPROVED),
    ("origination", "ApplicationRejected"): _application(K.APPLICATION_REJECTED),
    ("servicing", "LoanActivated"): _loan(K.MONEY_SENT),
    ("servicing", "PayoutFailed"): _loan(K.PAYOUT_FAILED),
    ("servicing", "RepaymentReceived"): _loan(K.REPAYMENT_RECEIVED),
    ("servicing", "LoanRepaid"): _loan(K.LOAN_REPAID),
    ("credit", "BorrowingLimitChanged"): _limit_changed,
    ("identity", "IdentitySubmitted"): _identity(K.IDENTITY_SUBMITTED),
    ("identity", "IdentityVerified"): _identity(K.IDENTITY_VERIFIED),
    ("identity", "IdentityRejected"): _identity(K.IDENTITY_REJECTED),
    ("identity", "ReferralJoined"): _referral,
    ("support", "StaffReplied"): _support_reply,
}


def plan_for(source: str, record: OutboxRecord) -> Planned | None:
    """The notification an outbox entry calls for, or None (most events notify nobody)."""
    plan = EVENT_PLANS.get((source, record.event_type))
    if plan is None:
        return None
    try:
        return plan(record.payload)
    except (KeyError, TypeError, AttributeError):
        log.warning("%s event %s has an unexpected shape; skipped", source, record.event_id)
        return None


class OutboxRelay:
    def __init__(
        self,
        *,
        feeds: Mapping[str, OutboxFeed],
        cursors: RelayCursors,
        notifier: Notifier,
        clock: Clock,
        batch: int = 200,
        settle: timedelta = timedelta(seconds=60),
    ) -> None:
        self._feeds = feeds
        self._cursors = cursors
        self._notifier = notifier
        self._clock = clock
        self._batch = batch
        self._settle = settle

    def run(self) -> int:
        """Handle every new entry of every source; returns how many notifications are new."""
        return sum(self._run_source(source, feed) for source, feed in self._feeds.items())

    def _run_source(self, source: str, feed: OutboxFeed) -> int:
        handled = 0
        cursor = self._cursors.get(source)
        read_from = cursor
        settled_before = self._clock.now() - self._settle
        while True:
            records = feed.after(read_from, self._batch)
            moving = cursor == read_from
            for record in records:
                planned = plan_for(source, record)
                if planned is not None:
                    try:
                        created = self._notifier.notify(
                            source_key=f"{source}:{record.event_id}",
                            borrower_id=planned.borrower_id,
                            kind=planned.kind,
                            params=planned.params,
                        )
                    except Exception:
                        log.exception("could not notify for %s:%s", source, record.event_id)
                        self._save(source, cursor)
                        return handled
                    handled += int(created)
                if moving and record.occurred_at <= settled_before:
                    cursor = record.position
                else:
                    moving = False
                read_from = record.position
            if len(records) < self._batch:
                break
        self._save(source, cursor)
        return handled

    def _save(self, source: str, cursor: int) -> None:
        if cursor != self._cursors.get(source):
            self._cursors.put(source, cursor)
