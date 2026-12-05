"""A borrower's help ticket and its chat thread with staff (ADR 0016).

A ticket is `open` while it waits for staff, `answered` once staff replied, and `closed` when the
borrower or staff close it. A borrower message moves it back to `open`. Nobody writes in a closed
ticket; staff can reopen it. Each message has a sequence number in its thread; each side's read
marker is the last sequence number it saw, so unread counts never depend on clock precision.
"""

from __future__ import annotations

import re
import secrets
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from uuid import UUID, uuid4

from lending.shared.domain.model import (
    AggregateRoot,
    DomainError,
    DomainEvent,
    StateConflict,
    require_utc,
)
from lending.shared.domain.text import InvalidText, clean_text

SUBJECT_MIN, SUBJECT_MAX = 3, 80
BODY_MAX = 2000
PREVIEW = 120  # characters of the last message shown in lists
REPLY_PREVIEW = 100  # characters of a staff reply carried to the notification
MAX_ACTIVE_TICKETS = 3  # open or answered tickets per borrower
ACKNOWLEDGEMENT = "Thanks, we have your request. Our team usually replies within a few hours."
STAFF_FALLBACK_NAME = "LendWise support"

_REFERENCE = re.compile(r"LW-[A-Z0-9]{6}")
_REFERENCE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"


class InvalidTicket(DomainError):
    pass


class Category(StrEnum):
    LOAN = "loan"
    REPAYMENT = "repayment"
    PAYOUT = "payout"
    ACCOUNT = "account"
    ID_CHECK = "id_check"
    OTHER = "other"


class TicketStatus(StrEnum):
    OPEN = "open"
    ANSWERED = "answered"
    CLOSED = "closed"


class Author(StrEnum):
    BORROWER = "borrower"
    STAFF = "staff"
    SYSTEM = "system"


def generate_reference() -> str:
    """A fresh human-friendly reference, `LW-` and six uppercase letters or digits."""
    return "LW-" + "".join(secrets.choice(_REFERENCE_ALPHABET) for _ in range(6))


@dataclass(frozen=True, slots=True)
class Message:
    id: UUID
    seq: int  # 1, 2, 3 ... within the ticket
    author: Author
    author_id: str | None  # the borrower or staff member; None for system messages
    author_name: str | None
    body: str
    created_at: datetime


@dataclass(frozen=True, kw_only=True)
class TicketOpened(DomainEvent):
    ticket_id: UUID
    borrower_id: str
    reference: str
    category: Category


@dataclass(frozen=True, kw_only=True)
class BorrowerMessagePosted(DomainEvent):
    ticket_id: UUID
    borrower_id: str
    message_id: UUID


@dataclass(frozen=True, kw_only=True)
class StaffReplied(DomainEvent):
    ticket_id: UUID
    borrower_id: str
    message_id: UUID
    staff_id: str
    preview: str  # the first REPLY_PREVIEW characters, for the borrower's notification


@dataclass(frozen=True, kw_only=True)
class TicketStatusChanged(DomainEvent):
    ticket_id: UUID
    borrower_id: str
    status: TicketStatus
    changed_by: str


def _text(value: str, name: str, low: int, high: int) -> str:
    """Clean text (ADR 0022): a subject is one line; a message keeps its line breaks."""
    try:
        return clean_text(value, field=name, low=low, high=high, multiline=name == "message")
    except InvalidText as error:
        raise InvalidTicket(str(error), field=name) from None


class Ticket(AggregateRoot):
    def __init__(
        self,
        *,
        id: UUID,
        reference: str,
        borrower_id: str,
        category: Category,
        subject: str,
        status: TicketStatus,
        created_at: datetime,
        updated_at: datetime,
        messages: list[Message],
        borrower_read_seq: int = 0,
        staff_read_seq: int = 0,
        version: int = 0,
    ) -> None:
        super().__init__()
        if not _REFERENCE.fullmatch(reference):
            raise InvalidTicket("reference must be LW- and six uppercase letters or digits")
        if not borrower_id:
            raise InvalidTicket("borrower_id is required")
        self.id = id
        self.reference = reference
        self.borrower_id = borrower_id
        self.category = category
        self.subject = subject
        self.status = status
        self.created_at = require_utc(created_at, "created_at")
        self.updated_at = require_utc(updated_at, "updated_at")
        self.messages = sorted(messages, key=lambda m: m.seq)
        self.borrower_read_seq = borrower_read_seq
        self.staff_read_seq = staff_read_seq
        self.version = version

    @classmethod
    def open(
        cls,
        *,
        ticket_id: UUID,
        reference: str,
        borrower_id: str,
        category: Category,
        subject: str,
        message: str,
        at: datetime,
    ) -> Ticket:
        at = require_utc(at, "at")
        ticket = cls(
            id=ticket_id,
            reference=reference,
            borrower_id=borrower_id,
            category=category,
            subject=_text(subject, "subject", SUBJECT_MIN, SUBJECT_MAX),
            status=TicketStatus.OPEN,
            created_at=at,
            updated_at=at,
            messages=[],
        )
        ticket._append(Author.BORROWER, borrower_id, None, message, at)
        ticket._append(Author.SYSTEM, None, None, ACKNOWLEDGEMENT, at)
        ticket.borrower_read_seq = ticket.last_seq
        ticket._record(
            TicketOpened(
                occurred_at=at,
                ticket_id=ticket_id,
                borrower_id=borrower_id,
                reference=reference,
                category=category,
            )
        )
        return ticket

    # --- Reading -------------------------------------------------------------------------

    @property
    def last_seq(self) -> int:
        return self.messages[-1].seq if self.messages else 0

    @property
    def last_message(self) -> Message | None:
        return self.messages[-1] if self.messages else None

    @property
    def is_active(self) -> bool:
        """Counts toward the borrower's limit of open tickets."""
        return self.status is not TicketStatus.CLOSED

    @property
    def unread_for_borrower(self) -> int:
        return sum(
            1 for m in self.messages if m.author is Author.STAFF and m.seq > self.borrower_read_seq
        )

    @property
    def unread_for_staff(self) -> int:
        return sum(
            1 for m in self.messages if m.author is Author.BORROWER and m.seq > self.staff_read_seq
        )

    def mark_read_by_borrower(self) -> bool:
        """Returns whether anything changed."""
        if self.borrower_read_seq == self.last_seq:
            return False
        self.borrower_read_seq = self.last_seq
        return True

    def mark_read_by_staff(self) -> bool:
        if self.staff_read_seq == self.last_seq:
            return False
        self.staff_read_seq = self.last_seq
        return True

    # --- Writing -------------------------------------------------------------------------

    def post_from_borrower(self, body: str, at: datetime) -> Message:
        self._require_writable()
        message = self._append(Author.BORROWER, self.borrower_id, None, body, at)
        self.borrower_read_seq = message.seq
        self.status = TicketStatus.OPEN
        self._record(
            BorrowerMessagePosted(
                occurred_at=message.created_at,
                ticket_id=self.id,
                borrower_id=self.borrower_id,
                message_id=message.id,
            )
        )
        return message

    def reply_from_staff(
        self, staff_id: str, staff_name: str | None, body: str, at: datetime
    ) -> Message:
        if not staff_id:
            raise InvalidTicket("staff_id is required")
        self._require_writable()
        name = (staff_name or "").strip() or STAFF_FALLBACK_NAME
        message = self._append(Author.STAFF, staff_id, name, body, at)
        self.staff_read_seq = message.seq
        self.status = TicketStatus.ANSWERED
        self._record(
            StaffReplied(
                occurred_at=message.created_at,
                ticket_id=self.id,
                borrower_id=self.borrower_id,
                message_id=message.id,
                staff_id=staff_id,
                preview=message.body[:REPLY_PREVIEW],
            )
        )
        return message

    def close_by_borrower(self, at: datetime) -> None:
        self.set_status(TicketStatus.CLOSED, self.borrower_id, at)

    def set_status(self, status: TicketStatus, changed_by: str, at: datetime) -> None:
        at = self._check_time(at)
        if status is self.status:
            return
        self.status = status
        self.updated_at = at
        self._record(
            TicketStatusChanged(
                occurred_at=at,
                ticket_id=self.id,
                borrower_id=self.borrower_id,
                status=status,
                changed_by=changed_by,
            )
        )

    # --- Helpers -------------------------------------------------------------------------

    def _require_writable(self) -> None:
        if self.status is TicketStatus.CLOSED:
            raise StateConflict("the ticket is closed")

    def _check_time(self, at: datetime) -> datetime:
        at = require_utc(at, "at")
        if at < self.updated_at:
            raise InvalidTicket("a change cannot predate the ticket's last activity")
        return at

    def _append(
        self,
        author: Author,
        author_id: str | None,
        author_name: str | None,
        body: str,
        at: datetime,
    ) -> Message:
        at = self._check_time(at)
        message = Message(
            id=uuid4(),
            seq=self.last_seq + 1,
            author=author,
            author_id=author_id,
            author_name=author_name,
            body=_text(body, "message", 1, BODY_MAX),
            created_at=at,
        )
        self.messages.append(message)
        self.updated_at = at
        return message
