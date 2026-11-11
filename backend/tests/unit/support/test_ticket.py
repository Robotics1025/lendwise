"""A support ticket: a borrower's question and the chat thread staff answer it in."""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from lending.shared.domain.model import DomainError, StateConflict
from lending.support.domain.ticket import (
    ACKNOWLEDGEMENT,
    Author,
    Category,
    InvalidTicket,
    StaffReplied,
    Ticket,
    TicketOpened,
    TicketStatus,
    TicketStatusChanged,
    generate_reference,
)

AT = datetime(2026, 11, 12, 9, 0, tzinfo=UTC)
LATER = AT + timedelta(minutes=5)


def _ticket(subject: str = "Where is my money?", message: str = "I applied yesterday") -> Ticket:
    return Ticket.open(
        ticket_id=uuid4(),
        reference="LW-AB12CD",
        borrower_id="borrower-1",
        category=Category.PAYOUT,
        subject=subject,
        message=message,
        at=AT,
    )


def test_opening_a_ticket_adds_the_message_then_an_acknowledgement() -> None:
    ticket = _ticket("  Where is my money?  ", "  I applied yesterday ")
    assert ticket.status is TicketStatus.OPEN
    assert ticket.subject == "Where is my money?"
    assert [(m.author, m.body) for m in ticket.messages] == [
        (Author.BORROWER, "I applied yesterday"),
        (Author.SYSTEM, ACKNOWLEDGEMENT),
    ]
    assert [m.seq for m in ticket.messages] == [1, 2]
    assert ticket.created_at == ticket.updated_at == AT
    assert ticket.unread_for_borrower == 0
    assert [type(e) for e in ticket.pull_events()] == [TicketOpened]


@pytest.mark.parametrize(
    ("subject", "message"),
    [("ab", "hello"), ("x" * 81, "hello"), ("   ", "hello"), ("Hello", ""), ("Hello", "x" * 2001)],
)
def test_subject_and_message_lengths_are_checked_after_trimming(subject: str, message: str) -> None:
    with pytest.raises(InvalidTicket):
        _ticket(subject, message)


def test_a_reference_is_lw_and_six_uppercase_letters_or_digits() -> None:
    for _ in range(50):
        assert re.fullmatch(r"LW-[A-Z0-9]{6}", generate_reference())
    with pytest.raises(InvalidTicket):
        Ticket.open(
            ticket_id=uuid4(),
            reference="LW-abc123",
            borrower_id="b",
            category=Category.OTHER,
            subject="Hello",
            message="Hi",
            at=AT,
        )


def test_a_staff_reply_answers_the_ticket_and_is_unread_until_the_borrower_reads() -> None:
    ticket = _ticket()
    ticket.pull_events()
    message = ticket.reply_from_staff("staff-1", "Amina", "We are on it", LATER)
    assert (message.author, message.author_name, message.seq) == (Author.STAFF, "Amina", 3)
    assert ticket.status is TicketStatus.ANSWERED
    assert ticket.updated_at == LATER
    assert ticket.unread_for_borrower == 1
    [event] = ticket.pull_events()
    assert isinstance(event, StaffReplied)
    assert (event.ticket_id, event.borrower_id, event.preview) == (
        ticket.id,
        "borrower-1",
        "We are on it",
    )
    ticket.mark_read_by_borrower()
    assert ticket.unread_for_borrower == 0


def test_a_long_reply_is_previewed_in_100_characters() -> None:
    ticket = _ticket()
    ticket.pull_events()
    ticket.reply_from_staff("staff-1", "Amina", "y" * 300, LATER)
    [event] = ticket.pull_events()
    assert isinstance(event, StaffReplied) and event.preview == "y" * 100


def test_unread_counts_track_the_other_side_and_writing_marks_the_thread_read() -> None:
    ticket = _ticket()
    assert ticket.unread_for_staff == 1  # the opening message (the acknowledgement is system)
    ticket.reply_from_staff("staff-1", None, "One", LATER)
    ticket.reply_from_staff("staff-1", None, "Two", LATER)
    assert ticket.unread_for_borrower == 2
    assert ticket.unread_for_staff == 0
    ticket.post_from_borrower("Thanks", LATER)
    assert ticket.unread_for_borrower == 0
    assert ticket.unread_for_staff == 1
    ticket.mark_read_by_staff()
    assert ticket.unread_for_staff == 0


def test_a_borrower_message_reopens_an_answered_ticket() -> None:
    ticket = _ticket()
    ticket.reply_from_staff("staff-1", None, "Done", LATER)
    ticket.post_from_borrower("  Not yet  ", LATER)
    assert ticket.status is TicketStatus.OPEN
    assert ticket.messages[-1].body == "Not yet"


def test_nobody_writes_in_a_closed_ticket() -> None:
    ticket = _ticket()
    ticket.close_by_borrower(LATER)
    assert ticket.status is TicketStatus.CLOSED
    with pytest.raises(StateConflict):
        ticket.post_from_borrower("Hello?", LATER)
    with pytest.raises(StateConflict):
        ticket.reply_from_staff("staff-1", None, "Hello", LATER)


def test_closing_twice_changes_nothing() -> None:
    ticket = _ticket()
    ticket.pull_events()
    ticket.close_by_borrower(LATER)
    assert [type(e) for e in ticket.pull_events()] == [TicketStatusChanged]
    ticket.close_by_borrower(LATER + timedelta(minutes=1))
    assert ticket.pull_events() == []
    assert ticket.updated_at == LATER


def test_staff_set_any_status_and_a_change_is_an_event() -> None:
    ticket = _ticket()
    ticket.pull_events()
    ticket.set_status(TicketStatus.CLOSED, "staff-1", LATER)
    ticket.set_status(TicketStatus.OPEN, "staff-1", LATER)
    ticket.set_status(TicketStatus.OPEN, "staff-1", LATER)
    events = ticket.pull_events()
    assert [(e.status, e.changed_by) for e in events if isinstance(e, TicketStatusChanged)] == [
        (TicketStatus.CLOSED, "staff-1"),
        (TicketStatus.OPEN, "staff-1"),
    ]


def test_messages_are_checked_and_cannot_go_back_in_time() -> None:
    ticket = _ticket()
    with pytest.raises(InvalidTicket):
        ticket.post_from_borrower("   ", LATER)
    with pytest.raises(InvalidTicket):
        ticket.reply_from_staff("staff-1", None, "x" * 2001, LATER)
    with pytest.raises(DomainError):
        ticket.post_from_borrower("Hello", AT - timedelta(seconds=1))


def test_naive_times_are_refused() -> None:
    with pytest.raises(DomainError):
        Ticket.open(
            ticket_id=uuid4(),
            reference="LW-AB12CD",
            borrower_id="b",
            category=Category.OTHER,
            subject="Hello",
            message="Hi",
            at=datetime(2026, 11, 12),  # noqa: DTZ001 - naive on purpose
        )
