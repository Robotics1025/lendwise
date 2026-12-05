"""Borrower inbox, devices and preferences, and the staff delivery log (ADR 0012).

Borrowers see and change only their own notifications, devices and preferences; a notification
or device that belongs to someone else behaves as if it did not exist.
"""

from __future__ import annotations

from collections.abc import Sequence

from lending.notifications.application.notifier import effective_preferences
from lending.notifications.application.ports import (
    BorrowerContacts,
    DeliveryLog,
    DeliveryStatus,
    Device,
    DeviceTokens,
    NotificationRepository,
    PreferencesRepository,
    PushSender,
    PushStatus,
    SmsSender,
)
from lending.notifications.application.views import (
    DeliveryLogView,
    DeliveryView,
    NotificationListView,
    NotificationView,
    PreferencesView,
    SkippedView,
    StaffSendView,
)
from lending.notifications.domain.notification import (
    STAFF_MESSAGE_KIND,
    Channel,
    Preferences,
    StaffMessage,
    staff_message,
)
from lending.shared.application.errors import (
    Conflict,
    InvalidRequest,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.ports import Clock
from lending.shared.application.security import Actor, Role, require_role

LOG_READERS = (Role.ADMIN, Role.AUDITOR)
MESSAGE_WRITERS = (Role.ADMIN,)
MAX_RECIPIENTS = 500
PLATFORMS = ("android", "ios", "web")
MAX_LIMIT = 100
MAX_TOKEN_LENGTH = 4096


def _cursor(raw: str | None) -> int | None:
    if raw is None or raw == "":
        return None
    if not raw.isdigit() or len(raw) > 18:
        raise InvalidRequest("invalid pagination cursor")
    return int(raw)


def _limit(limit: int) -> int:
    if isinstance(limit, bool) or not 1 <= limit <= MAX_LIMIT:
        raise InvalidRequest(f"limit must be between 1 and {MAX_LIMIT}")
    return limit


class NotificationService:
    def __init__(
        self,
        *,
        notifications: NotificationRepository,
        devices: DeviceTokens,
        preferences: PreferencesRepository,
        contacts: BorrowerContacts,
        deliveries: DeliveryLog,
        clock: Clock,
        sms: SmsSender | None = None,
        push: PushSender | None = None,
    ) -> None:
        self._notifications = notifications
        self._devices = devices
        self._preferences = preferences
        self._contacts = contacts
        self._deliveries = deliveries
        self._clock = clock
        self._sms = sms
        self._push = push

    # --- Inbox ---------------------------------------------------------------------------

    def my_notifications(
        self, actor: Actor, cursor: str | None, limit: int = 20
    ) -> NotificationListView:
        require_role(actor, Role.BORROWER)
        page = self._notifications.page(actor.id, _cursor(cursor), _limit(limit))
        return NotificationListView(
            items=[NotificationView.of(n) for n in page.items],
            next_cursor=None if page.next_cursor is None else str(page.next_cursor),
            unread_count=page.unread_count,
        )

    def mark_read(self, actor: Actor, notification_id: str) -> None:
        require_role(actor, Role.BORROWER)
        if not self._notifications.mark_read(actor.id, notification_id, self._clock.now()):
            raise NotFound(f"notification {notification_id} not found")

    def mark_all_read(self, actor: Actor) -> None:
        require_role(actor, Role.BORROWER)
        self._notifications.mark_all_read(actor.id, self._clock.now())

    # --- Devices -------------------------------------------------------------------------

    def register_device(self, actor: Actor, token: str, platform: str) -> None:
        require_role(actor, Role.BORROWER)
        token = token.strip()
        if not token or len(token) > MAX_TOKEN_LENGTH:
            raise InvalidRequest("token must be 1 to 4096 characters")
        if platform not in PLATFORMS:
            raise InvalidRequest(f"platform must be one of {list(PLATFORMS)}")
        self._devices.upsert(Device(token, platform, actor.id, self._clock.now()))

    def remove_device(self, actor: Actor, token: str) -> None:
        require_role(actor, Role.BORROWER)
        self._devices.remove(actor.id, token)

    # --- Preferences ---------------------------------------------------------------------

    def preferences(self, actor: Actor) -> PreferencesView:
        require_role(actor, Role.BORROWER)
        contact = self._contacts.contact_for(actor.id)
        return PreferencesView.of(effective_preferences(self._preferences.get(actor.id), contact))

    def set_preferences(self, actor: Actor, wanted: Preferences) -> PreferencesView:
        """Store the channel toggles. `wanted.marketing` is ignored: the marketing choice is a
        consent that identity records (`POST /v1/me/marketing`, ADR 0022)."""
        require_role(actor, Role.BORROWER)
        self._preferences.put(actor.id, wanted)
        contact = self._contacts.contact_for(actor.id)
        return PreferencesView.of(effective_preferences(wanted, contact))

    # --- Staff ---------------------------------------------------------------------------

    def delivery_log(
        self,
        actor: Actor,
        borrower_id: str | None,
        cursor: str | None,
        limit: int = 50,
        kind: str | None = None,
    ) -> DeliveryLogView:
        if not any(actor.has(role) for role in LOG_READERS):
            raise PermissionDenied(f"requires one of the roles {[r.value for r in LOG_READERS]}")
        page = self._deliveries.page(
            borrower_id or None, _cursor(cursor), _limit(limit), kind or None
        )
        return DeliveryLogView(
            items=[DeliveryView.of(d) for d in page.items],
            next_cursor=None if page.next_cursor is None else str(page.next_cursor),
        )

    def send_staff_message(
        self,
        actor: Actor,
        borrower_ids: Sequence[str],
        channel: str,
        title: str,
        text: str,
        idempotency_key: str,
        *,
        promotion: bool = False,
    ) -> StaffSendView:
        """Send borrowers a message a staff member typed, by SMS or push notification.

        SMS goes to the sign-in phone. Push goes to every device the borrower registered and
        respects their push toggle. A promotion reaches only borrowers who agreed to marketing.
        Each recipient is sent, failed or skipped (with a reason); nobody is sent twice for the
        same Idempotency-Key. Messages are kept in the delivery log (kind `staff_message`,
        detail "title\nbody").
        """
        if not any(actor.has(role) for role in MESSAGE_WRITERS):
            raise PermissionDenied(
                f"requires one of the roles {[r.value for r in MESSAGE_WRITERS]}"
            )
        recipients = list(dict.fromkeys(b for b in borrower_ids if b))
        if not 1 <= len(recipients) <= MAX_RECIPIENTS:
            raise InvalidRequest(f"send to 1 to {MAX_RECIPIENTS} customers at a time")
        try:
            chosen = Channel(channel)
        except ValueError:
            raise InvalidRequest("channel must be sms or push") from None
        if chosen is Channel.EMAIL:
            raise InvalidRequest("channel must be sms or push")
        message = staff_message(chosen, title, text)
        if message is None:
            raise InvalidRequest(
                "an SMS needs 1 to 459 characters; a push needs a title of 1 to 65 "
                "characters and a message of 1 to 240"
            )
        if chosen is Channel.SMS and self._sms is None:
            raise Conflict("SMS sending is not set up on this server")
        if chosen is Channel.PUSH and self._push is None:
            raise Conflict("push notifications are not set up on this server")
        results: list[DeliveryView] = []
        skipped: list[SkippedView] = []
        for borrower_id in recipients:
            reason = self._why_not(chosen, borrower_id, promotion)
            if reason:
                skipped.append(SkippedView(borrower_id, reason))
                continue
            sent = self._send_one(chosen, borrower_id, message, idempotency_key)
            if sent is None:
                skipped.append(SkippedView(borrower_id, "already_sent"))
            else:
                results.append(sent)
        return StaffSendView(
            items=results,
            sent=sum(1 for r in results if r.status == DeliveryStatus.SENT.value),
            failed=sum(1 for r in results if r.status != DeliveryStatus.SENT.value),
            skipped=skipped,
        )

    def _why_not(self, channel: Channel, borrower_id: str, promotion: bool) -> str:
        """Why this borrower cannot get the message, or "" when they can."""
        contact = self._contacts.contact_for(borrower_id)
        if contact is None:
            return "not_found"
        if promotion and not contact.marketing_opt_in:
            return "no_marketing_consent"
        if channel is Channel.SMS:
            return "" if contact.phone else "no_phone"
        prefs = effective_preferences(self._preferences.get(borrower_id), contact)
        if not prefs.push:
            return "push_turned_off"
        return "" if self._devices.for_borrower(borrower_id) else "no_app"

    def _send_one(
        self, channel: Channel, borrower_id: str, message: StaffMessage, idempotency_key: str
    ) -> DeliveryView | None:
        source_key = f"staff_message:{idempotency_key}:{borrower_id}"
        claimed = self._deliveries.claim(
            source_key=source_key,
            channel=channel.value,
            borrower_id=borrower_id,
            kind=STAFF_MESSAGE_KIND,
            status=DeliveryStatus.SENDING,
            detail=message.detail,
            at=self._clock.now(),
        )
        if not claimed:
            return None
        if channel is Channel.SMS:
            contact = self._contacts.contact_for(borrower_id)
            status = self._send_sms(
                contact.phone if contact and contact.phone else "", message.body
            )
        else:
            status = self._send_push(borrower_id, message.title, message.body)
        done = self._clock.now()
        self._deliveries.finish(source_key, channel.value, status, message.detail, done)
        return DeliveryView(
            borrower_id=borrower_id,
            kind=STAFF_MESSAGE_KIND,
            channel=channel.value,
            status=status.value,
            detail=message.detail,
            sent_at=done.isoformat(),
        )

    def _send_sms(self, phone: str, body: str) -> DeliveryStatus:
        assert self._sms is not None
        try:
            self._sms.send(phone, body)
        except Exception:
            return DeliveryStatus.FAILED
        return DeliveryStatus.SENT

    def _send_push(self, borrower_id: str, title: str, body: str) -> DeliveryStatus:
        assert self._push is not None
        sent = 0
        for device in self._devices.for_borrower(borrower_id):
            result = self._push.send(device.token, title, body, {"route": "/notifications"})
            if result.status is PushStatus.SENT:
                sent += 1
            elif result.status is PushStatus.TOKEN_INVALID:
                self._devices.forget(device.token)
        return DeliveryStatus.SENT if sent else DeliveryStatus.FAILED
