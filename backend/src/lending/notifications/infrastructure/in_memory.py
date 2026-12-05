"""In-memory notification stores for tests and development; lost on restart."""

from __future__ import annotations

import copy
import itertools
import threading
from dataclasses import dataclass, field
from datetime import datetime

from lending.notifications.application.ports import (
    Delivery,
    DeliveryPage,
    DeliveryStatus,
    Device,
    NotificationPage,
)
from lending.notifications.domain.notification import Notification, Preferences


@dataclass
class _Stored:
    seq: int
    notification: Notification


@dataclass
class _State:
    notifications: dict[str, _Stored] = field(default_factory=dict)  # by source_key
    devices: dict[str, Device] = field(default_factory=dict)  # by token
    preferences: dict[str, Preferences] = field(default_factory=dict)
    deliveries: dict[tuple[str, str], Delivery] = field(default_factory=dict)
    cursors: dict[str, int] = field(default_factory=dict)


class InMemoryNotificationStore:
    """Every port of the context over one shared state, guarded by one lock."""

    def __init__(self) -> None:
        self.state = _State()
        self.lock = threading.Lock()
        self._seq = itertools.count(1)
        self.notifications = _Notifications(self)
        self.devices = _Devices(self)
        self.preferences = _Preferences(self)
        self.deliveries = _Deliveries(self)
        self.cursors = _Cursors(self)

    def next_seq(self) -> int:
        return next(self._seq)


class _Notifications:
    def __init__(self, store: InMemoryNotificationStore) -> None:
        self._store = store

    def add_if_absent(self, notification: Notification) -> bool:
        with self._store.lock:
            state = self._store.state
            if notification.source_key in state.notifications:
                return False
            state.notifications[notification.source_key] = _Stored(
                self._store.next_seq(), copy.deepcopy(notification)
            )
            return True

    def _mine(self, borrower_id: str) -> list[_Stored]:
        found = [
            s
            for s in self._store.state.notifications.values()
            if s.notification.borrower_id == borrower_id
        ]
        return sorted(found, key=lambda s: s.seq, reverse=True)

    def page(self, borrower_id: str, before: int | None, limit: int) -> NotificationPage:
        with self._store.lock:
            mine = self._mine(borrower_id)
            unread = sum(1 for s in mine if s.notification.read_at is None)
            rows = [s for s in mine if before is None or s.seq < before][: limit + 1]
            page = rows[:limit]
            return NotificationPage(
                items=[copy.deepcopy(s.notification) for s in page],
                next_cursor=page[-1].seq if len(rows) > limit else None,
                unread_count=unread,
            )

    def mark_read(self, borrower_id: str, notification_id: str, at: datetime) -> bool:
        with self._store.lock:
            for stored in self._mine(borrower_id):
                if str(stored.notification.id) == notification_id:
                    stored.notification.mark_read(at)
                    return True
            return False

    def mark_all_read(self, borrower_id: str, at: datetime) -> int:
        with self._store.lock:
            changed = 0
            for stored in self._mine(borrower_id):
                if stored.notification.read_at is None:
                    stored.notification.mark_read(at)
                    changed += 1
            return changed


class _Devices:
    def __init__(self, store: InMemoryNotificationStore) -> None:
        self._store = store

    def upsert(self, device: Device) -> None:
        with self._store.lock:
            self._store.state.devices[device.token] = device

    def remove(self, borrower_id: str, token: str) -> None:
        with self._store.lock:
            devices = self._store.state.devices
            if token in devices and devices[token].borrower_id == borrower_id:
                del devices[token]

    def forget(self, token: str) -> None:
        with self._store.lock:
            self._store.state.devices.pop(token, None)

    def for_borrower(self, borrower_id: str) -> list[Device]:
        with self._store.lock:
            return [d for d in self._store.state.devices.values() if d.borrower_id == borrower_id]


class _Preferences:
    def __init__(self, store: InMemoryNotificationStore) -> None:
        self._store = store

    def get(self, borrower_id: str) -> Preferences | None:
        with self._store.lock:
            return self._store.state.preferences.get(borrower_id)

    def put(self, borrower_id: str, preferences: Preferences) -> None:
        with self._store.lock:
            self._store.state.preferences[borrower_id] = preferences


class _Deliveries:
    def __init__(self, store: InMemoryNotificationStore) -> None:
        self._store = store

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
        with self._store.lock:
            deliveries = self._store.state.deliveries
            if (source_key, channel) in deliveries:
                return False
            deliveries[(source_key, channel)] = Delivery(
                self._store.next_seq(), source_key, channel, borrower_id, kind, status, detail, at
            )
            return True

    def finish(
        self, source_key: str, channel: str, status: DeliveryStatus, detail: str, at: datetime
    ) -> None:
        with self._store.lock:
            deliveries = self._store.state.deliveries
            current = deliveries.get((source_key, channel))
            if current is not None:
                deliveries[(source_key, channel)] = Delivery(
                    current.id,
                    source_key,
                    channel,
                    current.borrower_id,
                    current.kind,
                    status,
                    detail,
                    at,
                )

    def page(
        self, borrower_id: str | None, before: int | None, limit: int, kind: str | None = None
    ) -> DeliveryPage:
        with self._store.lock:
            rows = sorted(
                (
                    d
                    for d in self._store.state.deliveries.values()
                    if (borrower_id is None or d.borrower_id == borrower_id)
                    and (kind is None or d.kind == kind)
                    and (before is None or d.id < before)
                ),
                key=lambda d: d.id,
                reverse=True,
            )[: limit + 1]
        page = rows[:limit]
        return DeliveryPage(page, page[-1].id if len(rows) > limit else None)


class _Cursors:
    def __init__(self, store: InMemoryNotificationStore) -> None:
        self._store = store

    def get(self, source: str) -> int:
        with self._store.lock:
            return self._store.state.cursors.get(source, 0)

    def put(self, source: str, position: int) -> None:
        with self._store.lock:
            self._store.state.cursors[source] = position
