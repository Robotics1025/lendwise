"""Ports the notifications context depends on (ADR 0012).

Stores are not financial: each method is its own atomic write, and every write that a retry
could repeat is idempotent by key (a notification per `source_key`, a delivery per
`(source_key, channel)`), so a relay that runs twice sends nothing twice.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Protocol

from lending.notifications.domain.notification import Contact, Notification, Preferences

# --- Senders -------------------------------------------------------------------------------


class PushStatus(StrEnum):
    SENT = "sent"
    FAILED = "failed"
    TOKEN_INVALID = "token_invalid"  # the device unregistered; forget the token


@dataclass(frozen=True, slots=True)
class PushResult:
    status: PushStatus
    detail: str = ""


class PushSender(Protocol):
    def send(self, token: str, title: str, body: str, data: Mapping[str, str]) -> PushResult:
        """Deliver to one device. Never raises for a provider answer; returns it instead."""
        ...


class SmsSender(Protocol):
    def send(self, phone: str, text: str) -> None:
        """Send one SMS; raises when it could not be handed to the provider."""
        ...


class EmailSender(Protocol):
    def send(self, *, to: str, subject: str, body: str) -> None:
        """Send one email; raises when it could not be handed to the server."""
        ...


# --- Stores --------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Device:
    token: str
    platform: str  # android, ios or web
    borrower_id: str
    updated_at: datetime


class DeviceTokens(Protocol):
    def upsert(self, device: Device) -> None:
        """Register a token; a token already known (even for another borrower) moves here."""
        ...

    def remove(self, borrower_id: str, token: str) -> None:
        """Forget the borrower's token; nothing happens if it is not theirs."""
        ...

    def forget(self, token: str) -> None:
        """Forget a token the push provider says is no longer valid."""
        ...

    def for_borrower(self, borrower_id: str) -> list[Device]: ...


@dataclass(frozen=True, slots=True)
class NotificationPage:
    items: list[Notification]
    next_cursor: int | None
    unread_count: int


class NotificationRepository(Protocol):
    def add_if_absent(self, notification: Notification) -> bool:
        """Store it unless one with the same `source_key` exists; True when stored now."""
        ...

    def page(self, borrower_id: str, before: int | None, limit: int) -> NotificationPage:
        """The borrower's notifications, newest first; `before` is a previous `next_cursor`."""
        ...

    def mark_read(self, borrower_id: str, notification_id: str, at: datetime) -> bool:
        """Mark one of the borrower's notifications read; False if it is not theirs."""
        ...

    def mark_all_read(self, borrower_id: str, at: datetime) -> int: ...


class PreferencesRepository(Protocol):
    def get(self, borrower_id: str) -> Preferences | None: ...

    def put(self, borrower_id: str, preferences: Preferences) -> None: ...


class DeliveryStatus(StrEnum):
    SENDING = "sending"  # claimed; a crash here leaves it unsent rather than sent twice
    SENT = "sent"
    FAILED = "failed"
    SKIPPED = "skipped"


@dataclass(frozen=True, slots=True)
class Delivery:
    id: int
    source_key: str
    channel: str
    borrower_id: str
    kind: str
    status: DeliveryStatus
    detail: str
    sent_at: datetime


@dataclass(frozen=True, slots=True)
class DeliveryPage:
    items: list[Delivery]
    next_cursor: int | None


class DeliveryLog(Protocol):
    def claim(
        self,
        *,
        source_key: str,
        channel: str,
        borrower_id: str,
        kind: str,
        status: DeliveryStatus,
        detail: str,
        at: datetime,
    ) -> bool:
        """Record the first delivery for `(source_key, channel)`; False if one exists."""
        ...

    def finish(
        self, source_key: str, channel: str, status: DeliveryStatus, detail: str, at: datetime
    ) -> None: ...

    def page(
        self, borrower_id: str | None, before: int | None, limit: int, kind: str | None = None
    ) -> DeliveryPage:
        """Newest first, for staff; optionally only one kind."""
        ...


class RelayCursors(Protocol):
    """How far the relay has read each source context's outbox."""

    def get(self, source: str) -> int: ...

    def put(self, source: str, position: int) -> None: ...


# --- Other contexts ------------------------------------------------------------------------


class BorrowerContacts(Protocol):
    """A borrower's phone, email and marketing consent (identity context)."""

    def contact_for(self, borrower_id: str) -> Contact | None: ...


@dataclass(frozen=True, slots=True)
class DueLoan:
    """An active loan's next instalment (servicing context). Amounts are decimal strings."""

    loan_id: str
    borrower_id: str
    currency: str
    instalment_number: int
    due_date: str  # ISO date
    amount_due: str  # what is left of that instalment
    days_overdue: int


class DueLoans(Protocol):
    def due_facts(self, today: str) -> list[DueLoan]: ...


@dataclass(frozen=True, slots=True)
class ExpiringOffer:
    """An approved offer the borrower has not accepted yet (origination context)."""

    application_id: str
    borrower_id: str
    amount: str
    currency: str
    expires_at: str  # ISO UTC timestamp


class ExpiringOffers(Protocol):
    def expiring_before(self, now: datetime, cutoff: datetime) -> list[ExpiringOffer]: ...


@dataclass(frozen=True, slots=True)
class UnfinishedSignup:
    """A borrower who signed up but has not sent their ID for checking yet (identity context)."""

    borrower_id: str
    signed_up_at: datetime
    name: str = ""  # as the borrower gave it; "" when not known yet


class UnfinishedSignups(Protocol):
    def unfinished_between(self, start: datetime, end: datetime) -> list[UnfinishedSignup]:
        """Borrowers who signed up in `[start, end)` and have not submitted their identity."""
        ...
