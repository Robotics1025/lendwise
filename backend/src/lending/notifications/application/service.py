"""Borrower inbox, devices and preferences, and the staff delivery log (ADR 0012).

Borrowers see and change only their own notifications, devices and preferences; a notification
or device that belongs to someone else behaves as if it did not exist.
"""

from __future__ import annotations

from lending.notifications.application.notifier import effective_preferences
from lending.notifications.application.ports import (
    BorrowerContacts,
    DeliveryLog,
    Device,
    DeviceTokens,
    NotificationRepository,
    PreferencesRepository,
)
from lending.notifications.application.views import (
    DeliveryLogView,
    DeliveryView,
    NotificationListView,
    NotificationView,
    PreferencesView,
)
from lending.notifications.domain.notification import Preferences
from lending.shared.application.errors import InvalidRequest, NotFound, PermissionDenied
from lending.shared.application.ports import Clock
from lending.shared.application.security import Actor, Role, require_role

LOG_READERS = (Role.LOAN_OFFICER, Role.CREDIT_MANAGER, Role.OPERATIONS, Role.AUDITOR)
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
    ) -> None:
        self._notifications = notifications
        self._devices = devices
        self._preferences = preferences
        self._contacts = contacts
        self._deliveries = deliveries
        self._clock = clock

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
        """Store the channel toggles; the marketing choice is recorded by identity."""
        require_role(actor, Role.BORROWER)
        contact = self._contacts.contact_for(actor.id)
        current = effective_preferences(self._preferences.get(actor.id), contact)
        if wanted.marketing != current.marketing:
            self._contacts.set_marketing(actor.id, wanted.marketing)
        self._preferences.put(actor.id, wanted)
        return PreferencesView.of(wanted)

    # --- Staff ---------------------------------------------------------------------------

    def delivery_log(
        self, actor: Actor, borrower_id: str | None, cursor: str | None, limit: int = 50
    ) -> DeliveryLogView:
        if not any(actor.has(role) for role in LOG_READERS):
            raise PermissionDenied(f"requires one of the roles {[r.value for r in LOG_READERS]}")
        page = self._deliveries.page(borrower_id or None, _cursor(cursor), _limit(limit))
        return DeliveryLogView(
            items=[DeliveryView.of(d) for d in page.items],
            next_cursor=None if page.next_cursor is None else str(page.next_cursor),
        )
