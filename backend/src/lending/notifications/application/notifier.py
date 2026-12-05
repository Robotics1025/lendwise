"""Create a notification once and deliver it once per channel (ADR 0012).

`notify` is safe to call again for the same `source_key`: the notification is stored only once,
and each channel is claimed in the delivery log before it is sent, so a retry (or a second relay
running at the same time) never sends twice. A crash between the claim and the send leaves that
channel `sending`, i.e. unsent: for messages to people, a rare missed message is preferred to a
duplicate one.
"""

from __future__ import annotations

import dataclasses
import logging
from collections.abc import Mapping

from lending.notifications.application.ports import (
    BorrowerContacts,
    DeliveryLog,
    DeliveryStatus,
    DeviceTokens,
    EmailSender,
    NotificationRepository,
    PreferencesRepository,
    PushSender,
    PushStatus,
    SmsSender,
)
from lending.notifications.domain.notification import (
    Channel,
    Contact,
    Notification,
    NotificationKind,
    PlannedChannel,
    Preferences,
    plan_channels,
)
from lending.shared.application.ports import Clock

log = logging.getLogger(__name__)

EMAIL_FOOTER = "\n\nOpen the LendWise app to see more.\n\nLendWise"


@dataclasses.dataclass(frozen=True, slots=True)
class Senders:
    """The outside channels; None means the channel is switched off."""

    push: PushSender | None
    sms: SmsSender | None
    email: EmailSender | None


def effective_preferences(stored: Preferences | None, contact: Contact | None) -> Preferences:
    """Stored toggles, with marketing always taken from identity (where consents live)."""
    marketing = contact.marketing_opt_in if contact is not None else False
    if stored is None:
        return Preferences.default(marketing=marketing)
    return dataclasses.replace(stored, marketing=marketing)


class Notifier:
    def __init__(
        self,
        *,
        notifications: NotificationRepository,
        deliveries: DeliveryLog,
        devices: DeviceTokens,
        preferences: PreferencesRepository,
        contacts: BorrowerContacts,
        senders: Senders,
        clock: Clock,
    ) -> None:
        self._notifications = notifications
        self._deliveries = deliveries
        self._devices = devices
        self._preferences = preferences
        self._contacts = contacts
        self._senders = senders
        self._clock = clock

    def notify(
        self,
        *,
        source_key: str,
        borrower_id: str,
        kind: NotificationKind,
        params: Mapping[str, str],
    ) -> bool:
        """Store and deliver; True when the notification is new."""
        note = Notification.create(
            source_key=source_key,
            borrower_id=borrower_id,
            kind=kind,
            params=params,
            at=self._clock.now(),
        )
        created = self._notifications.add_if_absent(note)
        try:
            contact = self._contacts.contact_for(borrower_id)
        except Exception:
            log.exception("could not read contact details; sending push only")
            contact = None
        prefs = effective_preferences(self._preferences.get(borrower_id), contact)
        for planned in plan_channels(kind, prefs, contact):
            self._deliver(note, planned, contact)
        return created

    def _deliver(
        self, note: Notification, planned: PlannedChannel, contact: Contact | None
    ) -> None:
        channel = planned.channel
        status, detail = DeliveryStatus.SENDING, ""
        if not planned.allowed:
            status, detail = DeliveryStatus.SKIPPED, planned.reason
        elif self._sender(channel) is None:
            status, detail = DeliveryStatus.SKIPPED, "channel_off"
        claimed = self._deliveries.claim(
            source_key=note.source_key,
            channel=channel.value,
            borrower_id=note.borrower_id,
            kind=note.kind.value,
            status=status,
            detail=detail,
            at=self._clock.now(),
        )
        if not claimed or status is not DeliveryStatus.SENDING:
            return
        try:
            status, detail = self._send(note, channel, contact)
        except Exception as error:
            log.warning("%s delivery of %s failed: %s", channel, note.source_key, type(error))
            status, detail = DeliveryStatus.FAILED, type(error).__name__
        self._deliveries.finish(note.source_key, channel.value, status, detail, self._clock.now())

    def _sender(self, channel: Channel) -> object | None:
        return {
            Channel.PUSH: self._senders.push,
            Channel.SMS: self._senders.sms,
            Channel.EMAIL: self._senders.email,
        }[channel]

    def _send(
        self, note: Notification, channel: Channel, contact: Contact | None
    ) -> tuple[DeliveryStatus, str]:
        if channel is Channel.PUSH and self._senders.push is not None:
            return self._push(self._senders.push, note)
        if channel is Channel.SMS and self._senders.sms is not None and contact and contact.phone:
            self._senders.sms.send(contact.phone, f"LendWise: {note.body}")
            return DeliveryStatus.SENT, ""
        if (
            channel is Channel.EMAIL
            and self._senders.email is not None
            and contact
            and contact.email
        ):
            self._senders.email.send(
                to=contact.email, subject=note.title, body=note.body + EMAIL_FOOTER
            )
            return DeliveryStatus.SENT, ""
        return DeliveryStatus.SKIPPED, "no_address"

    def _push(self, sender: PushSender, note: Notification) -> tuple[DeliveryStatus, str]:
        devices = self._devices.for_borrower(note.borrower_id)
        if not devices:
            return DeliveryStatus.SKIPPED, "no_device"
        data = {**note.data, "notification_id": str(note.id)}
        sent = failed = invalid = 0
        for device in devices:
            result = sender.send(device.token, note.title, note.body, data)
            if result.status is PushStatus.SENT:
                sent += 1
            elif result.status is PushStatus.TOKEN_INVALID:
                invalid += 1
                self._devices.forget(device.token)
            else:
                failed += 1
        detail = f"devices={len(devices)} sent={sent} failed={failed} invalid={invalid}"
        return (DeliveryStatus.SENT if sent else DeliveryStatus.FAILED), detail
