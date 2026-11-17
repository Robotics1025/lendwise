"""Read models for support tickets (contract types `Ticket`, `TicketDetail`, `SupportMessage`).

`unread_count` is always the staff messages the borrower has not read. Staff views add the
borrower's id and `staff_unread_count`, the borrower messages staff have not read.
"""

from __future__ import annotations

import json
from dataclasses import dataclass

from lending.shared.application.serialization import from_primitive, to_primitive
from lending.support.domain.ticket import PREVIEW, Message, Ticket


@dataclass(frozen=True, slots=True)
class LastMessageView:
    author: str
    body: str
    created_at: str

    @classmethod
    def of(cls, message: Message) -> LastMessageView:
        return cls(message.author.value, message.body[:PREVIEW], message.created_at.isoformat())


@dataclass(frozen=True, slots=True)
class MessageView:
    id: str
    author: str
    author_name: str | None
    body: str
    created_at: str

    @classmethod
    def of(cls, message: Message) -> MessageView:
        return cls(
            id=str(message.id),
            author=message.author.value,
            author_name=message.author_name,
            body=message.body,
            created_at=message.created_at.isoformat(),
        )

    def to_dict(self) -> dict[str, object]:
        result: dict[str, object] = to_primitive(self)
        return result

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), sort_keys=True)

    @classmethod
    def from_json(cls, raw: str) -> MessageView:
        return from_primitive(cls, json.loads(raw))


def _base(ticket: Ticket) -> dict[str, object]:
    last = ticket.last_message
    return {
        "id": str(ticket.id),
        "reference": ticket.reference,
        "category": ticket.category.value,
        "subject": ticket.subject,
        "status": ticket.status.value,
        "created_at": ticket.created_at.isoformat(),
        "updated_at": ticket.updated_at.isoformat(),
        "last_message": None if last is None else LastMessageView.of(last),
        "unread_count": ticket.unread_for_borrower,
    }


def _messages(ticket: Ticket) -> tuple[MessageView, ...]:
    return tuple(MessageView.of(m) for m in ticket.messages)


class _Serializable:
    def to_dict(self) -> dict[str, object]:
        result: dict[str, object] = to_primitive(self)
        return result


@dataclass(frozen=True, slots=True)
class TicketView(_Serializable):
    id: str
    reference: str
    category: str
    subject: str
    status: str
    created_at: str
    updated_at: str
    last_message: LastMessageView | None
    unread_count: int

    @classmethod
    def of(cls, ticket: Ticket) -> TicketView:
        return cls(**_base(ticket))  # type: ignore[arg-type]

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), sort_keys=True)

    @classmethod
    def from_json(cls, raw: str) -> TicketView:
        return from_primitive(cls, json.loads(raw))


@dataclass(frozen=True, slots=True)
class TicketDetailView(_Serializable):
    id: str
    reference: str
    category: str
    subject: str
    status: str
    created_at: str
    updated_at: str
    last_message: LastMessageView | None
    unread_count: int
    messages: tuple[MessageView, ...]

    @classmethod
    def of(cls, ticket: Ticket) -> TicketDetailView:
        return cls(**_base(ticket), messages=_messages(ticket))  # type: ignore[arg-type]


@dataclass(frozen=True, slots=True)
class StaffTicketView(_Serializable):
    id: str
    reference: str
    category: str
    subject: str
    status: str
    created_at: str
    updated_at: str
    last_message: LastMessageView | None
    unread_count: int
    borrower_id: str
    staff_unread_count: int

    @classmethod
    def of(cls, ticket: Ticket) -> StaffTicketView:
        return cls(
            **_base(ticket),  # type: ignore[arg-type]
            borrower_id=ticket.borrower_id,
            staff_unread_count=ticket.unread_for_staff,
        )

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), sort_keys=True)

    @classmethod
    def from_json(cls, raw: str) -> StaffTicketView:
        return from_primitive(cls, json.loads(raw))


@dataclass(frozen=True, slots=True)
class StaffTicketDetailView(_Serializable):
    id: str
    reference: str
    category: str
    subject: str
    status: str
    created_at: str
    updated_at: str
    last_message: LastMessageView | None
    unread_count: int
    borrower_id: str
    staff_unread_count: int
    messages: tuple[MessageView, ...]

    @classmethod
    def of(cls, ticket: Ticket) -> StaffTicketDetailView:
        return cls(
            **_base(ticket),  # type: ignore[arg-type]
            borrower_id=ticket.borrower_id,
            staff_unread_count=ticket.unread_for_staff,
            messages=_messages(ticket),
        )


@dataclass(frozen=True, slots=True)
class TicketList(_Serializable):
    """The borrower's tickets (all of them; a borrower has few)."""

    items: tuple[TicketView, ...]


@dataclass(frozen=True, slots=True)
class StaffTicketPage(_Serializable):
    items: tuple[StaffTicketView, ...]
    next_cursor: str | None
