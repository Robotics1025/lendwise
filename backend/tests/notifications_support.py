"""Shared fixtures for notification tests. Amounts and people are TEST FIXTURES."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any, Protocol

from lending.notifications.application.notifier import Notifier, Senders
from lending.notifications.application.ports import (
    DeliveryLog,
    DeviceTokens,
    DueLoan,
    ExpiringOffer,
    NotificationRepository,
    PreferencesRepository,
    RelayCursors,
    UnfinishedSignup,
)
from lending.notifications.application.relay import OutboxRelay
from lending.notifications.application.reminders import ReminderJob
from lending.notifications.application.service import NotificationService
from lending.notifications.domain.notification import Contact
from lending.notifications.infrastructure.fakes import (
    FakeEmailSender,
    FakePushSender,
    FakeSmsSender,
)
from lending.shared.application.outbox import OutboxFeed, OutboxRecord
from lending.shared.application.security import Actor, Role
from tests.support import FixedClock

# 10:00 in Kampala: inside reminder hours.
NOW = datetime(2026, 11, 11, 7, 0, tzinfo=UTC)
BORROWER = "00000000-0000-4000-8000-0000000000b1"
OTHER = "00000000-0000-4000-8000-0000000000b2"
ME = Actor(BORROWER, frozenset({Role.BORROWER}))
SOMEONE_ELSE = Actor(OTHER, frozenset({Role.BORROWER}))
LOAN = "00000000-0000-4000-8000-00000000100a"
APPLICATION = "00000000-0000-4000-8000-00000000a99a"


class Store(Protocol):
    notifications: NotificationRepository
    devices: DeviceTokens
    preferences: PreferencesRepository
    deliveries: DeliveryLog
    cursors: RelayCursors


class Contacts:
    def __init__(self) -> None:
        self.contacts: dict[str, Contact] = {
            BORROWER: Contact("+256772123456", "borrower@example.test", False),
            OTHER: Contact("+256772000002", None, False),
        }

    def contact_for(self, borrower_id: str) -> Contact | None:
        return self.contacts.get(borrower_id)


class ListFeed:
    """An outbox feed over records a test appends."""

    def __init__(self) -> None:
        self.records: list[OutboxRecord] = []

    def add(self, event_type: str, payload: dict[str, Any], at: datetime = NOW) -> OutboxRecord:
        position = len(self.records) + 1
        record = OutboxRecord(position, f"evt-{position}", event_type, at, payload)
        self.records.append(record)
        return record

    def after(self, position: int, limit: int) -> list[OutboxRecord]:
        return [r for r in self.records if r.position > position][:limit]


class DueLoansStub:
    def __init__(self) -> None:
        self.loans: list[DueLoan] = []
        self.asked: list[str] = []

    def due_facts(self, today: str) -> list[DueLoan]:
        self.asked.append(today)
        return list(self.loans)


class OffersStub:
    def __init__(self) -> None:
        self.offers: list[ExpiringOffer] = []

    def expiring_before(self, now: datetime, cutoff: datetime) -> list[ExpiringOffer]:
        return [o for o in self.offers if now < datetime.fromisoformat(o.expires_at) <= cutoff]


class SignupsStub:
    def __init__(self) -> None:
        self.signups: list[UnfinishedSignup] = []
        self.asked: list[tuple[datetime, datetime]] = []

    def unfinished_between(self, start: datetime, end: datetime) -> list[UnfinishedSignup]:
        self.asked.append((start, end))
        return [s for s in self.signups if start <= s.signed_up_at < end]


class Harness:
    def __init__(self, store: Store, feeds: dict[str, OutboxFeed] | None = None) -> None:
        self.store = store
        self.clock = FixedClock(NOW)
        self.contacts = Contacts()
        self.push = FakePushSender()
        self.sms = FakeSmsSender()
        self.email = FakeEmailSender()
        self.notifier = Notifier(
            notifications=store.notifications,
            deliveries=store.deliveries,
            devices=store.devices,
            preferences=store.preferences,
            contacts=self.contacts,
            senders=Senders(self.push, self.sms, self.email),
            clock=self.clock,
        )
        self.service = NotificationService(
            notifications=store.notifications,
            devices=store.devices,
            preferences=store.preferences,
            contacts=self.contacts,
            deliveries=store.deliveries,
            clock=self.clock,
            sms=self.sms,
            push=self.push,
        )
        self.feeds: dict[str, OutboxFeed] = feeds or {}
        self.relay = OutboxRelay(
            feeds=self.feeds, cursors=store.cursors, notifier=self.notifier, clock=self.clock
        )
        self.due = DueLoansStub()
        self.offers = OffersStub()
        self.signups = SignupsStub()
        self.reminders = ReminderJob(
            loans=self.due, offers=self.offers, notifier=self.notifier, signups=self.signups
        )
