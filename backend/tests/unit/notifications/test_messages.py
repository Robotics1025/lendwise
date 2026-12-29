"""Notification wording, deep links and channel policy (ADR 0012)."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest

from lending.notifications.domain.notification import (
    Channel,
    Contact,
    InvalidNotification,
    Notification,
    NotificationKind,
    Preferences,
    format_amount,
    format_day,
    plan_channels,
    render,
)

NOW = datetime(2026, 11, 11, 9, 0, tzinfo=UTC)
LOAN = "5b1e0c1e-0000-4000-8000-000000000001"
APP = "5b1e0c1e-0000-4000-8000-000000000002"
CONTACT = Contact(phone="+256772123456", email="borrower@example.test", marketing_opt_in=False)


def test_amounts_and_dates_read_the_way_borrowers_write_them() -> None:
    assert format_amount("95000", "UGX") == "UGX 95,000"
    assert format_amount("1234567.5", "KES") == "KES 1,234,567.50"
    assert format_day("2026-12-01") == "01 Dec 2026"
    assert format_day("2026-12-01T21:30:00+00:00") == "01 Dec 2026"


def test_every_kind_has_a_title_body_and_route() -> None:
    params = {
        "loan_id": LOAN,
        "application_id": APP,
        "amount": "95000",
        "currency": "UGX",
        "balance": "15000",
        "due_date": "2026-12-01",
        "expires_at": "2026-11-18T09:00:00+00:00",
        "days_overdue": "3",
        "limit": "500000",
    }
    for kind in NotificationKind:
        message = render(kind, params)
        assert message.title and message.body, kind
        assert message.route.startswith("/"), kind
        assert "{" not in message.body and "{" not in message.route, kind


def test_money_sent_names_the_amount_and_links_to_the_loan() -> None:
    message = render(
        NotificationKind.MONEY_SENT, {"loan_id": LOAN, "amount": "95000", "currency": "UGX"}
    )
    assert "UGX 95,000" in message.body
    assert message.route == f"/loans/{LOAN}"


def test_repayment_received_gives_the_new_balance() -> None:
    message = render(
        NotificationKind.REPAYMENT_RECEIVED,
        {"loan_id": LOAN, "amount": "55000", "balance": "55000", "currency": "UGX"},
    )
    assert "UGX 55,000" in message.body and "balance" in message.body.lower()


def test_identity_rejected_includes_the_reason_when_known() -> None:
    reason = "We could not read your ID photos."
    with_reason = render(NotificationKind.IDENTITY_REJECTED, {"reason": reason})
    without = render(NotificationKind.IDENTITY_REJECTED, {})
    assert reason in with_reason.body
    assert without.body and without.route == "/verify"


@pytest.mark.parametrize("days", ["1", "3", "7"])
def test_overdue_reminders_differ_by_day_and_never_shame(days: str) -> None:
    message = render(
        NotificationKind.REPAYMENT_OVERDUE,
        {
            "loan_id": LOAN,
            "amount": "55000",
            "currency": "UGX",
            "due_date": "2026-12-01",
            "days_overdue": days,
        },
    )
    text = f"{message.title} {message.body}".lower()
    for word in ("fail", "default", "penalt", "warning", "final", "legal", "shame", "late fee"):
        assert word not in text
    assert "01 Dec 2026" in message.body


def test_overdue_variants_are_distinct() -> None:
    base = {"loan_id": LOAN, "amount": "1", "currency": "UGX", "due_date": "2026-12-01"}
    bodies = {
        render(NotificationKind.REPAYMENT_OVERDUE, {**base, "days_overdue": d}).body
        for d in ("1", "3", "7")
    }
    assert len(bodies) == 3


def test_routes_for_each_kind() -> None:
    assert render(NotificationKind.LIMIT_INCREASED, {"limit": "1", "currency": "UGX"}).route == (
        "/account/level"
    )
    assert render(NotificationKind.REFERRAL_JOINED, {}).route == "/account/invite"
    assert render(NotificationKind.IDENTITY_SUBMITTED, {}).route == "/home"
    assert render(NotificationKind.IDENTITY_VERIFIED, {}).route == "/home"
    assert render(NotificationKind.FINISH_SIGNUP, {}).route == "/verify"
    assert (
        render(
            NotificationKind.LOAN_APPROVED,
            {
                "application_id": APP,
                "amount": "1",
                "currency": "UGX",
                "expires_at": "2026-11-18T00:00:00+00:00",
            },
        ).route
        == f"/applications/{APP}"
    )


def test_a_notification_requires_utc_and_a_borrower() -> None:
    with pytest.raises(InvalidNotification):
        Notification.create(
            source_key="k",
            borrower_id="",
            kind=NotificationKind.LOAN_REPAID,
            params={"loan_id": LOAN},
            at=NOW,
        )
    note = Notification.create(
        source_key="servicing:1",
        borrower_id="b-1",
        kind=NotificationKind.LOAN_REPAID,
        params={"loan_id": LOAN},
        at=NOW,
    )
    assert note.data["route"] == f"/loans/{LOAN}" and note.data["kind"] == "loan_repaid"
    assert note.read_at is None
    again = Notification.create(
        source_key="servicing:1",
        borrower_id="b-1",
        kind=NotificationKind.LOAN_REPAID,
        params={"loan_id": LOAN},
        at=NOW,
    )
    assert again.id == note.id  # the same source always makes the same notification


def test_marking_read_keeps_the_first_time() -> None:
    note = Notification.create(
        source_key="s", borrower_id="b", kind=NotificationKind.LOAN_REPAID, params={}, at=NOW
    )
    later = datetime(2026, 11, 12, tzinfo=UTC)
    note.mark_read(NOW)
    note.mark_read(later)
    assert note.read_at == NOW


def _planned(kind: NotificationKind, prefs: Preferences, contact: Contact | None) -> dict:
    return {p.channel: p.allowed for p in plan_channels(kind, prefs, contact)}


def test_push_always_sms_for_money_and_email_when_known() -> None:
    prefs = Preferences.default(marketing=False)
    assert _planned(NotificationKind.MONEY_SENT, prefs, CONTACT) == {
        Channel.PUSH: True,
        Channel.SMS: True,
        Channel.EMAIL: True,
    }
    assert _planned(NotificationKind.APPLICATION_RECEIVED, prefs, CONTACT) == {
        Channel.PUSH: True,
        Channel.EMAIL: True,
    }
    no_email = Contact(phone="+256772123456", email=None, marketing_opt_in=False)
    assert Channel.EMAIL not in _planned(NotificationKind.MONEY_SENT, prefs, no_email)


def test_opting_out_of_sms_keeps_transactional_money_sms() -> None:
    prefs = Preferences(push=False, sms=False, email=False, marketing=False)
    money = _planned(NotificationKind.REPAYMENT_RECEIVED, prefs, CONTACT)
    assert money == {Channel.PUSH: False, Channel.SMS: True, Channel.EMAIL: False}
    reminder = _planned(NotificationKind.REPAYMENT_DUE_TODAY, prefs, CONTACT)
    assert reminder[Channel.SMS] is False


def test_marketing_kinds_need_opt_in_outside_the_inbox() -> None:
    off = Preferences.default(marketing=False)
    on = Preferences.default(marketing=True)
    assert set(_planned(NotificationKind.REFERRAL_JOINED, off, CONTACT).values()) == {False}
    assert set(_planned(NotificationKind.REFERRAL_JOINED, on, CONTACT).values()) == {True}


def test_unknown_contact_gets_push_only() -> None:
    prefs = Preferences.default(marketing=False)
    assert _planned(NotificationKind.MONEY_SENT, prefs, None) == {Channel.PUSH: True}


def test_a_support_reply_shows_the_reply_and_links_to_the_ticket() -> None:
    ticket = "00000000-0000-4000-8000-00000000c0de"
    message = render(NotificationKind.SUPPORT_REPLY, {"ticket_id": ticket, "preview": "z" * 150})
    assert message.title == "LendWise support replied"
    assert message.body == "z" * 100
    assert message.route == "/help/chat"
    note = Notification.create(
        source_key="support:reply:1",
        borrower_id="b-1",
        kind=NotificationKind.SUPPORT_REPLY,
        params={"ticket_id": ticket, "preview": "Hello"},
        at=NOW,
    )
    assert note.data["route"] == "/help/chat"
    assert note.data["ticket_id"] == ticket
    assert render(NotificationKind.SUPPORT_REPLY, {}).body  # never empty
    assert _planned(NotificationKind.SUPPORT_REPLY, Preferences.default(marketing=False), CONTACT)[
        Channel.PUSH
    ]
