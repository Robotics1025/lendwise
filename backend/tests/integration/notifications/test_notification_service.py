"""Notifications through the application layer, on memory and on PostgreSQL (ADR 0012)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from lending.notifications.application.ports import DueLoan, ExpiringOffer, UnfinishedSignup
from lending.notifications.domain.notification import Contact, NotificationKind, Preferences
from lending.shared.application.errors import (
    InvalidRequest,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.security import Actor, Role
from tests.notifications_support import (
    APPLICATION,
    BORROWER,
    LOAN,
    ME,
    NOW,
    OTHER,
    SOMEONE_ELSE,
    Harness,
    ListFeed,
    Store,
)

OFFICER = Actor("officer-1", frozenset({Role.ADMIN}))
PRODUCT = Actor("pm-1", frozenset({Role.ADMIN}))
EARLIER = NOW - timedelta(minutes=10)


def money(amount: str) -> dict[str, str]:
    return {"amount": amount, "currency": "UGX"}


def activated(feed: ListFeed, borrower: str = BORROWER, at: datetime = EARLIER) -> None:
    feed.add(
        "LoanActivated",
        {
            "loan_id": LOAN,
            "borrower_id": borrower,
            "amount_sent": money("95000"),
            "occurred_at": at.isoformat(),
        },
        at,
    )


@pytest.fixture
def harness(store: Store) -> Harness:
    return Harness(
        store,
        {
            "servicing": ListFeed(),
            "origination": ListFeed(),
            "credit": ListFeed(),
            "identity": ListFeed(),
            "support": ListFeed(),
        },
    )


def feed(h: Harness, source: str) -> ListFeed:
    found = h.feeds[source]
    assert isinstance(found, ListFeed)
    return found


# --- Relay ---------------------------------------------------------------------------------


def test_a_payout_becomes_an_inbox_item_a_push_an_sms_and_an_email(harness: Harness) -> None:
    harness.service.register_device(ME, "device-token-1", "android")
    activated(feed(harness, "servicing"))
    assert harness.relay.run() == 1
    page = harness.service.my_notifications(ME, None)
    [item] = page.items
    assert item.kind == "money_sent" and "UGX 95,000" in item.body
    assert item.data["route"] == f"/loans/{LOAN}" and item.data["loan_id"] == LOAN
    assert page.unread_count == 1
    [push] = harness.push.sent
    assert push.token == "device-token-1" and push.data["notification_id"] == item.id
    [sms] = harness.sms.sent
    assert sms.phone == "+256772123456" and "UGX 95,000" in sms.text
    [mail] = harness.email.sent
    assert mail.to == "borrower@example.test" and mail.subject == item.title


def test_the_relay_is_idempotent_and_moves_its_cursor(harness: Harness) -> None:
    activated(feed(harness, "servicing"))
    harness.relay.run()
    assert harness.store.cursors.get("servicing") == 1
    assert harness.relay.run() == 0
    assert len(harness.sms.sent) == 1


def test_a_cursor_reset_resends_nothing(harness: Harness) -> None:
    activated(feed(harness, "servicing"))
    harness.relay.run()
    harness.store.cursors.put("servicing", 0)  # e.g. a crash before the cursor was saved
    assert harness.relay.run() == 0  # handled again, nothing new ...
    assert len(harness.sms.sent) == 1 and len(harness.email.sent) == 1  # ... but not resent
    assert len(harness.service.my_notifications(ME, None).items) == 1


def test_fresh_entries_are_handled_but_the_cursor_waits_for_them_to_settle(
    harness: Harness,
) -> None:
    activated(feed(harness, "servicing"), at=NOW)
    assert harness.relay.run() == 1
    assert harness.store.cursors.get("servicing") == 0
    harness.clock.current = NOW + timedelta(minutes=5)
    harness.relay.run()
    assert harness.store.cursors.get("servicing") == 1
    assert len(harness.sms.sent) == 1


def test_events_that_concern_nobody_move_the_cursor_without_notifying(harness: Harness) -> None:
    feed(harness, "origination").add(
        "ApplicationAssigned", {"application_id": APPLICATION}, EARLIER
    )
    assert harness.relay.run() == 0
    assert harness.store.cursors.get("origination") == 1


def test_each_source_event_maps_to_its_kind(harness: Harness) -> None:
    o, s, c, i = (feed(harness, n) for n in ("origination", "servicing", "credit", "identity"))
    base = {"application_id": APPLICATION, "borrower_id": BORROWER}
    o.add("ApplicationSubmitted", {**base, "amount": money("100000")}, EARLIER)
    o.add(
        "LoanApproved",
        {**base, "amount": money("100000"), "offer_expires_at": "2026-11-18T09:00:00+00:00"},
        EARLIER,
    )
    o.add("ApplicationRejected", base, EARLIER)
    loan = {"loan_id": LOAN, "borrower_id": BORROWER}
    s.add("PayoutFailed", loan, EARLIER)
    s.add(
        "RepaymentReceived", {**loan, "amount": money("55000"), "balance": money("55000")}, EARLIER
    )
    s.add("LoanRepaid", {**loan, "outcome": "repaid_on_time"}, EARLIER)
    c.add(
        "BorrowingLimitChanged",
        {
            "borrower_id": BORROWER,
            "from_limit": money("100000"),
            "to_limit": money("200000"),
            "frozen": False,
            "cause": "loan_repaid_on_time",
        },
        EARLIER,
    )
    c.add(
        "BorrowingLimitChanged",
        {
            "borrower_id": BORROWER,
            "from_limit": money("200000"),
            "to_limit": money("100000"),
            "frozen": False,
            "cause": "manual",
        },
        EARLIER,
    )
    i.add("IdentitySubmitted", {"account_id": BORROWER}, EARLIER)
    i.add("IdentityVerified", {"account_id": BORROWER, "reason_code": "ID_OK"}, EARLIER)
    i.add(
        "IdentityRejected",
        {"account_id": OTHER, "reason_code": "X", "reason_text": "Please retake the photo."},
        EARLIER,
    )
    i.add("ReferralJoined", {"referrer_id": BORROWER, "friend_id": OTHER}, EARLIER)
    harness.relay.run()
    kinds = [n.kind for n in harness.service.my_notifications(ME, None).items]
    assert sorted(kinds) == sorted(
        [
            "application_received",
            "loan_approved",
            "application_rejected",
            "payout_failed",
            "repayment_received",
            "loan_repaid",
            "limit_increased",  # the decrease notifies nobody
            "identity_submitted",
            "identity_verified",
            "referral_joined",
        ]
    )
    [rejected] = harness.service.my_notifications(SOMEONE_ELSE, None).items
    assert "Please retake the photo." in rejected.body


def test_preferences_turn_channels_off_except_money_sms(harness: Harness) -> None:
    harness.service.register_device(ME, "device-token-1", "ios")
    harness.service.set_preferences(
        ME, Preferences(push=False, sms=False, email=False, marketing=False)
    )
    activated(feed(harness, "servicing"))
    harness.relay.run()
    assert harness.push.sent == [] and harness.email.sent == []
    assert len(harness.sms.sent) == 1  # money movement is always confirmed by SMS
    log = {
        d.channel: (d.status, d.detail)
        for d in harness.service.delivery_log(OFFICER, BORROWER, None).items
    }
    assert log["push"] == ("skipped", "turned_off") and log["sms"][0] == "sent"


def test_an_invalid_push_token_is_forgotten(harness: Harness) -> None:
    harness.service.register_device(ME, "stale-token", "android")
    harness.push.invalid_tokens.add("stale-token")
    activated(feed(harness, "servicing"))
    harness.relay.run()
    assert harness.store.devices.for_borrower(BORROWER) == []
    [push] = [
        d for d in harness.service.delivery_log(OFFICER, None, None).items if d.channel == "push"
    ]
    assert push.status == "failed"


def test_a_failing_channel_is_logged_and_the_others_still_go(harness: Harness) -> None:
    harness.sms.failing = True
    activated(feed(harness, "servicing"))
    harness.relay.run()
    statuses = {
        d.channel: d.status for d in harness.service.delivery_log(OFFICER, BORROWER, None).items
    }
    assert statuses == {"push": "skipped", "sms": "failed", "email": "sent"}


# --- Reminders -----------------------------------------------------------------------------


def due(days_overdue: int, due_date: str) -> DueLoan:
    return DueLoan(LOAN, BORROWER, "UGX", 1, due_date, "55000", days_overdue)


def test_each_reminder_is_sent_once(harness: Harness) -> None:
    harness.due.loans = [due(0, "2026-11-14")]  # three days away (Kampala date 11 Nov)
    assert harness.reminders.run(NOW) == 1
    assert harness.reminders.run(NOW + timedelta(hours=1)) == 0
    harness.due.loans = [due(0, "2026-11-11")]
    assert harness.reminders.run(NOW) == 1
    assert harness.reminders.run(NOW) == 0
    kinds = [n.kind for n in harness.service.my_notifications(ME, None).items]
    assert kinds == ["repayment_due_today", "repayment_due_3d"]
    assert len(harness.sms.sent) == 1  # the 3-day reminder is not an SMS


def test_overdue_reminders_on_days_one_three_and_seven(harness: Harness) -> None:
    sent = []
    for days in range(1, 10):
        harness.due.loans = [due(days, "2026-11-01")]
        sent.append(harness.reminders.run(NOW))
    assert sent == [1, 0, 1, 0, 0, 0, 1, 0, 0]
    bodies = {n.body for n in harness.service.my_notifications(ME, None).items}
    assert len(bodies) == 3


def test_a_missed_day_sends_only_the_latest_step(harness: Harness) -> None:
    harness.due.loans = [due(8, "2026-11-01")]
    assert harness.reminders.run(NOW) == 1
    [item] = harness.service.my_notifications(ME, None).items
    assert item.kind == "repayment_overdue"


def test_no_reminders_at_night_in_kampala(harness: Harness) -> None:
    harness.due.loans = [due(0, "2026-11-11")]
    night = datetime(2026, 11, 11, 19, 30, tzinfo=UTC)  # 22:30 in Kampala
    assert harness.reminders.run(night) == 0
    assert harness.due.asked == []


def test_an_offer_close_to_expiry_is_reminded_once(harness: Harness) -> None:
    harness.offers.offers = [
        ExpiringOffer(
            APPLICATION, BORROWER, "100000", "UGX", (NOW + timedelta(hours=5)).isoformat()
        )
    ]
    assert harness.reminders.run(NOW) == 1
    assert harness.reminders.run(NOW) == 0
    [item] = harness.service.my_notifications(ME, None).items
    assert item.kind == NotificationKind.OFFER_EXPIRING.value
    assert item.data["route"] == f"/applications/{APPLICATION}"


def test_unfinished_sign_up_is_reminded_on_days_one_three_and_seven(harness: Harness) -> None:
    harness.service.register_device(ME, "device-token-1", "android")
    harness.signups.signups = [UnfinishedSignup(BORROWER, NOW, "Amina")]
    sent = [harness.reminders.run(NOW + timedelta(days=day)) for day in range(0, 10)]
    assert sent == [0, 1, 0, 1, 0, 0, 0, 1, 0, 0]
    items = harness.service.my_notifications(ME, None).items
    assert {n.kind for n in items} == {NotificationKind.FINISH_SIGNUP.value}
    assert len({n.body for n in items}) == 3
    assert any("Amina" in n.title for n in items)
    assert all(n.data["route"] == "/kyc/documents" for n in items)
    assert len(harness.push.sent) == 3 and harness.sms.sent == []  # push + inbox, no SMS cost


def test_sign_up_reminders_look_back_a_little_over_a_week(harness: Harness) -> None:
    harness.reminders.run(NOW)
    [(start, end)] = harness.signups.asked
    assert end == NOW
    assert start == NOW - timedelta(days=8)


# --- Inbox, devices and preferences --------------------------------------------------------


def _notify(h: Harness, n: int, borrower: str = BORROWER) -> None:
    for i in range(n):
        h.notifier.notify(
            source_key=f"test:{borrower}:{i}",
            borrower_id=borrower,
            kind=NotificationKind.LOAN_REPAID,
            params={"loan_id": LOAN},
        )
        h.clock.current += timedelta(seconds=1)


def test_the_inbox_pages_newest_first(harness: Harness) -> None:
    _notify(harness, 5)
    first = harness.service.my_notifications(ME, None, limit=2)
    assert len(first.items) == 2 and first.next_cursor is not None
    assert first.items[0].created_at > first.items[1].created_at
    second = harness.service.my_notifications(ME, first.next_cursor, limit=2)
    third = harness.service.my_notifications(ME, second.next_cursor, limit=2)
    ids = [n.id for p in (first, second, third) for n in p.items]
    assert len(set(ids)) == 5 and third.next_cursor is None


def test_reading_one_and_all(harness: Harness) -> None:
    _notify(harness, 3)
    _notify(harness, 1, borrower=OTHER)
    [newest, *_] = harness.service.my_notifications(ME, None).items
    harness.service.mark_read(ME, newest.id)
    page = harness.service.my_notifications(ME, None)
    assert page.unread_count == 2 and page.items[0].read_at is not None
    harness.service.mark_all_read(ME)
    assert harness.service.my_notifications(ME, None).unread_count == 0
    assert harness.service.my_notifications(SOMEONE_ELSE, None).unread_count == 1


def test_a_borrower_cannot_read_someone_elses_notification(harness: Harness) -> None:
    _notify(harness, 1, borrower=OTHER)
    [theirs] = harness.service.my_notifications(SOMEONE_ELSE, None).items
    with pytest.raises(NotFound):
        harness.service.mark_read(ME, theirs.id)
    with pytest.raises(NotFound):
        harness.service.mark_read(ME, "not-a-uuid")


def test_devices_are_upserted_and_removed_only_by_their_owner(harness: Harness) -> None:
    harness.service.register_device(ME, "token-a", "android")
    harness.service.register_device(ME, "token-a", "android")
    assert len(harness.store.devices.for_borrower(BORROWER)) == 1
    harness.service.remove_device(SOMEONE_ELSE, "token-a")
    assert len(harness.store.devices.for_borrower(BORROWER)) == 1
    harness.service.register_device(SOMEONE_ELSE, "token-a", "android")  # same phone, new user
    assert harness.store.devices.for_borrower(BORROWER) == []
    harness.service.remove_device(SOMEONE_ELSE, "token-a")
    assert harness.store.devices.for_borrower(OTHER) == []
    with pytest.raises(InvalidRequest):
        harness.service.register_device(ME, "token-b", "blackberry")


def test_preferences_default_on_and_marketing_lives_in_identity(harness: Harness) -> None:
    view = harness.service.preferences(ME)
    assert (view.push, view.sms, view.email, view.marketing) == (True, True, True, False)
    saved = harness.service.set_preferences(
        ME, Preferences(push=True, sms=False, email=True, marketing=True)
    )
    # Marketing is identity's consent (ADR 0022): the channel toggles never change it.
    assert saved.marketing is False
    view = harness.service.preferences(ME)
    assert (view.sms, view.marketing) == (False, False)


def test_staff_log_needs_a_staff_role_and_pages(harness: Harness) -> None:
    _notify(harness, 3)
    with pytest.raises(PermissionDenied):
        harness.service.delivery_log(ME, None, None)
    first = harness.service.delivery_log(OFFICER, BORROWER, None, limit=2)
    assert len(first.items) == 2 and first.next_cursor is not None
    rest = harness.service.delivery_log(OFFICER, BORROWER, first.next_cursor, limit=50)
    assert len(first.items) + len(rest.items) == 9  # three notifications, three channels each
    with pytest.raises(InvalidRequest):
        harness.service.delivery_log(OFFICER, None, "abc")


def test_borrower_endpoints_require_the_borrower_role(harness: Harness) -> None:
    with pytest.raises(PermissionDenied):
        harness.service.my_notifications(OFFICER, None)
    with pytest.raises(PermissionDenied):
        harness.service.register_device(OFFICER, "t", "web")


def test_timestamps_are_utc(harness: Harness) -> None:
    _notify(harness, 1)
    [item] = harness.service.my_notifications(ME, None).items
    assert datetime.fromisoformat(item.created_at).utcoffset() == UTC.utcoffset(None)


def test_a_staff_support_reply_notifies_the_borrower(harness: Harness) -> None:
    ticket = "00000000-0000-4000-8000-00000000c0de"
    support = feed(harness, "support")
    support.add("TicketOpened", {"ticket_id": ticket, "borrower_id": BORROWER}, EARLIER)
    support.add(
        "StaffReplied",
        {"ticket_id": ticket, "borrower_id": BORROWER, "preview": "We sent it again today."},
        EARLIER,
    )
    assert harness.relay.run() == 1
    [item] = harness.service.my_notifications(ME, None).items
    assert (item.kind, item.title, item.body) == (
        "support_reply",
        "LendWise support replied",
        "We sent it again today.",
    )
    assert item.data["route"] == f"/support/tickets/{ticket}"
    assert item.data["ticket_id"] == ticket


# --- Staff messages ------------------------------------------------------------------------

AUDITOR = Actor("auditor-1", frozenset({Role.AUDITOR}))


def test_staff_text_a_borrower_and_the_message_is_logged(harness: Harness) -> None:
    send = harness.service.send_staff_message
    result = send(OFFICER, [BORROWER], "sms", "", "  Hello, call us back.  ", "key-0001")
    assert (result.sent, result.failed, result.skipped) == (1, 0, [])
    [sent] = result.items
    assert (sent.status, sent.detail, sent.channel) == ("sent", "Hello, call us back.", "sms")
    assert [(s.phone, s.text) for s in harness.sms.sent] == [
        ("+256772123456", "Hello, call us back.")
    ]
    [logged] = harness.service.delivery_log(AUDITOR, None, None, kind="staff_message").items
    assert (logged.borrower_id, logged.channel, logged.detail) == (
        BORROWER,
        "sms",
        "Hello, call us back.",
    )
    again = send(OFFICER, [BORROWER], "sms", "", "Hello again", "key-0001")
    assert [(s.borrower_id, s.reason) for s in again.skipped] == [(BORROWER, "already_sent")]
    assert len(harness.sms.sent) == 1


def test_a_group_message_reaches_everyone_it_can_and_says_why_not(harness: Harness) -> None:
    harness.contacts.contacts[OTHER] = Contact(None, None, False)
    result = harness.service.send_staff_message(
        OFFICER, [BORROWER, OTHER, "nobody", BORROWER], "sms", "", "Hello all", "key-0201"
    )
    assert result.sent == 1 and [i.borrower_id for i in result.items] == [BORROWER]
    assert {(s.borrower_id, s.reason) for s in result.skipped} == {
        (OTHER, "no_phone"),
        ("nobody", "not_found"),
    }
    assert len(harness.sms.sent) == 1


def test_a_promotion_reaches_only_customers_who_agreed_to_marketing(harness: Harness) -> None:
    harness.contacts.contacts[OTHER] = Contact("+256772000002", None, True)
    result = harness.service.send_staff_message(
        OFFICER, [BORROWER, OTHER], "sms", "", "New offer", "key-0202", promotion=True
    )
    assert [i.borrower_id for i in result.items] == [OTHER]
    assert [(s.borrower_id, s.reason) for s in result.skipped] == [
        (BORROWER, "no_marketing_consent")
    ]


def test_staff_push_a_borrower_on_every_device(harness: Harness) -> None:
    harness.service.register_device(ME, "phone-token", "android")
    harness.service.register_device(ME, "tablet-token", "ios")
    result = harness.service.send_staff_message(
        OFFICER, [BORROWER], "push", " Your  loan ", "We have news for you.", "key-0101"
    )
    [sent] = result.items
    assert (sent.status, sent.channel, sent.detail) == (
        "sent",
        "push",
        "Your loan\nWe have news for you.",
    )
    assert sorted(p.token for p in harness.push.sent) == ["phone-token", "tablet-token"]


def test_a_staff_push_skips_customers_without_the_app_or_with_push_off(
    harness: Harness,
) -> None:
    send = harness.service.send_staff_message
    first = send(OFFICER, [BORROWER], "push", "Hi", "No device yet", "key-0102")
    assert [s.reason for s in first.skipped] == ["no_app"]
    harness.service.register_device(ME, "phone-token", "android")
    harness.service.set_preferences(
        ME, Preferences(push=False, sms=True, email=True, marketing=False)
    )
    second = send(OFFICER, [BORROWER], "push", "Hi", "Push is off", "key-0103")
    assert [s.reason for s in second.skipped] == ["push_turned_off"]
    assert harness.push.sent == []


def test_a_failed_staff_message_is_recorded_as_failed(harness: Harness) -> None:
    harness.sms.failing = True
    result = harness.service.send_staff_message(OFFICER, [BORROWER], "sms", "", "Hello", "key-0002")
    assert (result.sent, result.failed) == (0, 1)
    [logged] = harness.service.delivery_log(OFFICER, BORROWER, None, kind="staff_message").items
    assert logged.status == "failed"


def test_staff_messages_check_the_content_and_the_recipients(harness: Harness) -> None:
    send = harness.service.send_staff_message
    for ids, channel, title, text in (
        ([BORROWER], "sms", "", "   "),
        ([BORROWER], "sms", "", "x" * 460),
        ([BORROWER], "push", "", "Body"),
        ([BORROWER], "push", "t" * 66, "Body"),
        ([BORROWER], "push", "Title", "b" * 241),
        ([BORROWER], "email", "", "Hello"),
        ([BORROWER], "fax", "", "Hello"),
        ([], "sms", "", "Hello"),
        ([f"b-{n}" for n in range(501)], "sms", "", "Hello"),
    ):
        with pytest.raises(InvalidRequest):
            send(OFFICER, ids, channel, title, text, "key-0003")
    assert harness.sms.sent == []


@pytest.mark.parametrize("actor", [AUDITOR, ME])
def test_only_admins_send_staff_messages(harness: Harness, actor: Actor) -> None:
    with pytest.raises(PermissionDenied):
        harness.service.send_staff_message(actor, [BORROWER], "sms", "", "Hello", "key-0007")
    assert harness.sms.sent == []
