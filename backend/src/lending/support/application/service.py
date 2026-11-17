"""Use cases for support tickets (ADR 0016).

Borrowers open tickets, write in them and close them; they only ever see their own. Operations,
loan officers, credit managers and admins read and answer every ticket; auditors only read.
Every change commits with its outbox events (a staff reply becomes a borrower notification
through the notifications relay, ADR 0012) and, for staff actions, an audit entry.

Reading a ticket moves the reader's read marker. A concurrent write may make that update stale;
the read is then retried, and if it still loses, the ticket is shown without moving the marker.
"""

from __future__ import annotations

import base64
import binascii
from collections.abc import Callable
from datetime import datetime
from uuid import UUID, uuid4

from lending.shared.application.errors import (
    Conflict,
    IdempotencyConflict,
    InvalidRequest,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.ports import Clock, IdempotencyRecord, fingerprint
from lending.shared.application.security import Actor, Role, require_role
from lending.shared.domain.model import DomainEvent, StateConflict
from lending.support.application.errors import TicketClosed, TooManyOpenTickets
from lending.support.application.ports import AuditEntry, TicketPosition, UnitOfWork
from lending.support.application.views import (
    MessageView,
    StaffTicketDetailView,
    StaffTicketPage,
    StaffTicketView,
    TicketDetailView,
    TicketList,
    TicketView,
)
from lending.support.domain.ticket import (
    MAX_ACTIVE_TICKETS,
    Category,
    Message,
    StaffReplied,
    Ticket,
    TicketStatus,
    TicketStatusChanged,
    generate_reference,
)

READERS = (Role.OPERATIONS, Role.LOAN_OFFICER, Role.CREDIT_MANAGER, Role.ADMIN, Role.AUDITOR)
RESPONDERS = (Role.OPERATIONS, Role.LOAN_OFFICER, Role.CREDIT_MANAGER, Role.ADMIN)
MAX_LIMIT = 100
REFERENCE_ATTEMPTS = 10
READ_ATTEMPTS = 3


def _require_any(actor: Actor, roles: tuple[Role, ...]) -> None:
    if not any(actor.has(role) for role in roles):
        raise PermissionDenied(f"requires one of the roles {[r.value for r in roles]}")


def _category(value: str) -> Category:
    try:
        return Category(value)
    except ValueError:
        raise InvalidRequest(f"unknown category {value!r}") from None


def _status(value: str) -> TicketStatus:
    try:
        return TicketStatus(value)
    except ValueError:
        raise InvalidRequest(f"unknown status {value!r}") from None


def encode_cursor(position: TicketPosition) -> str:
    raw = f"{position.updated_at.isoformat()}|{position.ticket_id}"
    return base64.urlsafe_b64encode(raw.encode()).decode()


def decode_cursor(cursor: str) -> TicketPosition:
    try:
        raw = base64.urlsafe_b64decode(cursor.encode("ascii")).decode()
        at, ticket_id = raw.split("|")
        updated_at = datetime.fromisoformat(at)
        if updated_at.utcoffset() is None:
            raise ValueError("naive timestamp")
        return TicketPosition(updated_at, UUID(ticket_id))
    except (ValueError, UnicodeError, binascii.Error):
        raise InvalidRequest("invalid pagination cursor") from None


def _audit(events: list[DomainEvent], ticket: Ticket, actor: Actor) -> list[AuditEntry]:
    """Audit entries for a staff member's reply or status change."""
    entries = []
    for event in events:
        if isinstance(event, StaffReplied):
            action, detail = "support.replied", {"message_id": str(event.message_id)}
        elif isinstance(event, TicketStatusChanged):
            action, detail = "support.status_changed", {"status": event.status.value}
        else:  # pragma: no cover - staff only reply and change status
            continue
        entries.append(
            AuditEntry(event.occurred_at, actor.id, action, ticket.id, ticket.borrower_id, detail)
        )
    return entries


class SupportService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        clock: Clock,
        references: Callable[[], str] = generate_reference,
    ) -> None:
        self._uow_factory = uow_factory
        self._clock = clock
        self._references = references

    # --- Borrower ------------------------------------------------------------------------

    def open_ticket(
        self,
        actor: Actor,
        category: str,
        subject: str,
        message: str,
        idempotency_key: str | None = None,
    ) -> TicketView:
        require_role(actor, Role.BORROWER)
        kind = _category(category)
        scope = f"support.ticket:{actor.id}"
        print_ = fingerprint({"category": kind.value, "subject": subject, "message": message})
        try:
            with self._uow_factory() as uow:
                if idempotency_key:
                    replay = self._replay(uow, scope, idempotency_key, print_)
                    if replay is not None:
                        return replay
                self._refuse_if_full(uow, actor.id)
                ticket = Ticket.open(
                    ticket_id=uuid4(),
                    reference=self._fresh_reference(uow),
                    borrower_id=actor.id,
                    category=kind,
                    subject=subject,
                    message=message,
                    at=self._clock.now(),
                )
                view = TicketView.of(ticket)
                uow.tickets.add(ticket)
                uow.outbox.append(ticket.pull_events())
                if idempotency_key:
                    uow.idempotency.put(
                        scope,
                        idempotency_key,
                        IdempotencyRecord(print_, str(ticket.id), view.to_json()),
                    )
                uow.commit()
                return view
        except IdempotencyConflict:
            raise
        except Conflict:
            # A concurrent request won: replay it, or say the borrower is now at the limit.
            with self._uow_factory() as uow:
                if idempotency_key:
                    replay = self._replay(uow, scope, idempotency_key, print_)
                    if replay is not None:
                        return replay
                self._refuse_if_full(uow, actor.id)
            raise

    def my_tickets(self, actor: Actor) -> TicketList:
        require_role(actor, Role.BORROWER)
        with self._uow_factory() as uow:
            tickets = uow.tickets.for_borrower(actor.id)
        return TicketList(items=tuple(TicketView.of(t) for t in tickets))

    def my_ticket(self, actor: Actor, ticket_id: str) -> TicketDetailView:
        """The thread, oldest message first; marks staff messages read for the borrower."""
        require_role(actor, Role.BORROWER)
        ticket = self._read(ticket_id, actor.id, Ticket.mark_read_by_borrower)
        return TicketDetailView.of(ticket)

    def post_message(
        self, actor: Actor, ticket_id: str, body: str, idempotency_key: str
    ) -> MessageView:
        """A retried post with the same key returns the first message instead of a copy."""
        require_role(actor, Role.BORROWER)

        def attempt(uow: UnitOfWork) -> tuple[str, str]:
            ticket = self._load(uow, ticket_id, borrower_id=actor.id)
            message = self._write(lambda: ticket.post_from_borrower(body, self._clock.now()))
            uow.tickets.update(ticket)
            uow.outbox.append(ticket.pull_events())
            return str(message.id), MessageView.of(message).to_json()

        request = {"ticket_id": ticket_id, "body": body}
        scope = f"support.message:{actor.id}"
        return MessageView.from_json(self._once(scope, idempotency_key, request, attempt))

    def close(self, actor: Actor, ticket_id: str) -> TicketView:
        require_role(actor, Role.BORROWER)
        with self._uow_factory() as uow:
            ticket = self._load(uow, ticket_id, borrower_id=actor.id)
            ticket.close_by_borrower(self._clock.now())
            events = ticket.pull_events()
            if events:
                uow.tickets.update(ticket)
                uow.outbox.append(events)
                uow.commit()
        return TicketView.of(ticket)

    # --- Staff ---------------------------------------------------------------------------

    def list_tickets(
        self, actor: Actor, *, status: str | None = None, cursor: str | None = None, limit: int = 20
    ) -> StaffTicketPage:
        _require_any(actor, READERS)
        if isinstance(limit, bool) or not 1 <= limit <= MAX_LIMIT:
            raise InvalidRequest(f"limit must be between 1 and {MAX_LIMIT}")
        wanted = None if status is None else _status(status)
        before = None if cursor is None else decode_cursor(cursor)
        with self._uow_factory() as uow:
            rows = uow.tickets.list(wanted, before, limit + 1)
        page = rows[:limit]
        next_cursor = None
        if len(rows) > limit:
            next_cursor = encode_cursor(TicketPosition(page[-1].updated_at, page[-1].id))
        return StaffTicketPage(
            items=tuple(StaffTicketView.of(t) for t in page), next_cursor=next_cursor
        )

    def ticket(self, actor: Actor, ticket_id: str) -> StaffTicketDetailView:
        """Any ticket; a responder reading it marks the borrower's messages read for staff.
        Auditors only read, so their reads change nothing."""
        _require_any(actor, READERS)
        if any(actor.has(role) for role in RESPONDERS):
            ticket = self._read(ticket_id, None, Ticket.mark_read_by_staff)
        else:
            with self._uow_factory() as uow:
                ticket = self._load(uow, ticket_id)
        return StaffTicketDetailView.of(ticket)

    def reply(self, actor: Actor, ticket_id: str, body: str, idempotency_key: str) -> MessageView:
        """A retried reply with the same key returns the first reply instead of a copy."""
        _require_any(actor, RESPONDERS)

        def attempt(uow: UnitOfWork) -> tuple[str, str]:
            ticket = self._load(uow, ticket_id)
            message = self._write(
                lambda: ticket.reply_from_staff(
                    actor.id, actor.display_name, body, self._clock.now()
                )
            )
            self._stage_staff_change(uow, ticket, actor)
            return str(message.id), MessageView.of(message).to_json()

        request = {"ticket_id": ticket_id, "body": body}
        scope = f"support.reply:{actor.id}"
        return MessageView.from_json(self._once(scope, idempotency_key, request, attempt))

    def set_status(
        self, actor: Actor, ticket_id: str, status: str, idempotency_key: str
    ) -> StaffTicketView:
        _require_any(actor, RESPONDERS)
        wanted = _status(status)

        def attempt(uow: UnitOfWork) -> tuple[str, str]:
            ticket = self._load(uow, ticket_id)
            ticket.set_status(wanted, actor.id, self._clock.now())
            self._stage_staff_change(uow, ticket, actor)
            return str(ticket.id), StaffTicketView.of(ticket).to_json()

        request = {"ticket_id": ticket_id, "status": wanted.value}
        scope = f"support.status:{actor.id}"
        return StaffTicketView.from_json(self._once(scope, idempotency_key, request, attempt))

    # --- Helpers -------------------------------------------------------------------------

    @staticmethod
    def _stage_staff_change(uow: UnitOfWork, ticket: Ticket, actor: Actor) -> None:
        events = ticket.pull_events()
        if not events:
            return
        uow.tickets.update(ticket)
        uow.outbox.append(events)
        for entry in _audit(events, ticket, actor):
            uow.audit.append(entry)

    def _once(
        self,
        scope: str,
        key: str,
        request: dict[str, str],
        attempt: Callable[[UnitOfWork], tuple[str, str]],
    ) -> str:
        """Run `attempt` once per key and commit it with the key; return the response JSON.

        `attempt` stages its changes and returns (resource id, response JSON). A repeated key
        with the same request returns the stored response; with another request, 409.
        """
        if not key:
            raise InvalidRequest("Idempotency-Key header is required")
        print_ = fingerprint(request)
        try:
            with self._uow_factory() as uow:
                stored = self._stored(uow, scope, key, print_)
                if stored is not None:
                    return stored
                resource_id, response = attempt(uow)
                uow.idempotency.put(scope, key, IdempotencyRecord(print_, resource_id, response))
                uow.commit()
                return response
        except IdempotencyConflict:
            raise
        except Conflict:
            # A concurrent request with the same key won: return what it stored.
            with self._uow_factory() as uow:
                stored = self._stored(uow, scope, key, print_)
            if stored is not None:
                return stored
            raise

    @staticmethod
    def _stored(uow: UnitOfWork, scope: str, key: str, print_: str) -> str | None:
        record = uow.idempotency.get(scope, key)
        if record is None:
            return None
        if record.fingerprint != print_:
            raise IdempotencyConflict("idempotency key was already used for a different request")
        return record.response

    @staticmethod
    def _write(change: Callable[[], Message]) -> Message:
        try:
            return change()
        except StateConflict:
            raise TicketClosed("the ticket is closed") from None

    def _read(
        self, ticket_id: str, borrower_id: str | None, mark: Callable[[Ticket], bool]
    ) -> Ticket:
        for _ in range(READ_ATTEMPTS):
            with self._uow_factory() as uow:
                ticket = self._load(uow, ticket_id, borrower_id=borrower_id)
                if not mark(ticket):
                    return ticket
                uow.tickets.update(ticket)
                try:
                    uow.commit()
                except Conflict:
                    continue
                return ticket
        with self._uow_factory() as uow:
            return self._load(uow, ticket_id, borrower_id=borrower_id)

    @staticmethod
    def _load(uow: UnitOfWork, ticket_id: str, *, borrower_id: str | None = None) -> Ticket:
        """A ticket by id; another borrower's ticket is reported as missing."""
        try:
            key = UUID(ticket_id)
        except ValueError:
            raise NotFound(f"ticket {ticket_id} not found") from None
        ticket = uow.tickets.get(key)
        if ticket is None or (borrower_id is not None and ticket.borrower_id != borrower_id):
            raise NotFound(f"ticket {ticket_id} not found")
        return ticket

    @staticmethod
    def _refuse_if_full(uow: UnitOfWork, borrower_id: str) -> None:
        active = sum(1 for t in uow.tickets.for_borrower(borrower_id) if t.is_active)
        if active >= MAX_ACTIVE_TICKETS:
            raise TooManyOpenTickets(MAX_ACTIVE_TICKETS)

    def _fresh_reference(self, uow: UnitOfWork) -> str:
        for _ in range(REFERENCE_ATTEMPTS):
            reference = self._references()
            if not uow.tickets.reference_taken(reference):
                return reference
        raise Conflict("could not find a free ticket reference")

    @staticmethod
    def _replay(uow: UnitOfWork, scope: str, key: str, print_: str) -> TicketView | None:
        record = uow.idempotency.get(scope, key)
        if record is None:
            return None
        if record.fingerprint != print_:
            raise IdempotencyConflict("idempotency key was already used for a different request")
        return TicketView.from_json(record.response)
