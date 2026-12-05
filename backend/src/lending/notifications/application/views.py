"""Read models for the notifications API (contract types in docs/api/mvp-contract.md)."""

from __future__ import annotations

from dataclasses import dataclass

from lending.notifications.application.ports import Delivery
from lending.notifications.domain.notification import Notification, Preferences


@dataclass(frozen=True, slots=True)
class NotificationView:
    id: str
    kind: str
    title: str
    body: str
    data: dict[str, str]
    created_at: str
    read_at: str | None

    @classmethod
    def of(cls, note: Notification) -> NotificationView:
        return cls(
            id=str(note.id),
            kind=note.kind.value,
            title=note.title,
            body=note.body,
            data=dict(note.data),
            created_at=note.created_at.isoformat(),
            read_at=None if note.read_at is None else note.read_at.isoformat(),
        )


@dataclass(frozen=True, slots=True)
class NotificationListView:
    items: list[NotificationView]
    next_cursor: str | None
    unread_count: int


@dataclass(frozen=True, slots=True)
class PreferencesView:
    push: bool
    sms: bool
    email: bool
    marketing: bool

    @classmethod
    def of(cls, prefs: Preferences) -> PreferencesView:
        return cls(push=prefs.push, sms=prefs.sms, email=prefs.email, marketing=prefs.marketing)


@dataclass(frozen=True, slots=True)
class DeliveryView:
    borrower_id: str
    kind: str
    channel: str
    status: str
    detail: str
    sent_at: str

    @classmethod
    def of(cls, delivery: Delivery) -> DeliveryView:
        return cls(
            borrower_id=delivery.borrower_id,
            kind=delivery.kind,
            channel=delivery.channel,
            status=delivery.status.value,
            detail=delivery.detail,
            sent_at=delivery.sent_at.isoformat(),
        )


@dataclass(frozen=True, slots=True)
class DeliveryLogView:
    items: list[DeliveryView]
    next_cursor: str | None


@dataclass(frozen=True, slots=True)
class SkippedView:
    borrower_id: str
    reason: str  # not_found, no_phone, no_app, push_turned_off, no_marketing_consent, already_sent


@dataclass(frozen=True, slots=True)
class StaffSendView:
    items: list[DeliveryView]
    sent: int
    failed: int
    skipped: list[SkippedView]
