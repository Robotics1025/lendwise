"""In-memory support storage for tests and local development; lost on restart.

Same guarantees as PostgreSQL: writes are staged and applied atomically at commit, a stale update,
a taken reference or a borrower's fourth open ticket raises `Conflict`, and outbox events and
audit entries only land with the change they describe.
"""

from __future__ import annotations

import copy
import threading
from collections.abc import Sequence
from dataclasses import dataclass, field
from types import TracebackType
from typing import Self
from uuid import UUID

from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord
from lending.shared.domain.model import DomainEvent
from lending.shared.infrastructure.outbox_feed import InMemoryOutboxFeed
from lending.support.application.ports import AuditEntry, TicketPosition
from lending.support.domain.ticket import MAX_ACTIVE_TICKETS, Ticket, TicketStatus


@dataclass
class _State:
    tickets: dict[UUID, Ticket] = field(default_factory=dict)
    outbox: list[DomainEvent] = field(default_factory=list)
    audit: list[AuditEntry] = field(default_factory=list)
    idempotency: dict[tuple[str, str], IdempotencyRecord] = field(default_factory=dict)


def _newest_first(tickets: list[Ticket]) -> list[Ticket]:
    return sorted(tickets, key=lambda t: (t.updated_at, str(t.id)), reverse=True)


class InMemorySupportStore:
    def __init__(self) -> None:
        self.state = _State()
        self.lock = threading.Lock()

    def unit_of_work(self) -> InMemorySupportUnitOfWork:
        return InMemorySupportUnitOfWork(self)

    def outbox_feed(self) -> InMemoryOutboxFeed:
        """Read-only view of the committed outbox, for the notifications relay (ADR 0012)."""
        return InMemoryOutboxFeed(lambda: self.state.outbox, self.lock)


class _Tickets:
    def __init__(self, uow: InMemorySupportUnitOfWork) -> None:
        self._uow = uow

    def _all(self) -> list[Ticket]:
        with self._uow.store.lock:
            return [copy.deepcopy(t) for t in self._uow.store.state.tickets.values()]

    def get(self, ticket_id: UUID) -> Ticket | None:
        with self._uow.store.lock:
            stored = self._uow.store.state.tickets.get(ticket_id)
            return None if stored is None else copy.deepcopy(stored)

    def add(self, ticket: Ticket) -> None:
        self._uow.staged[ticket.id] = (None, ticket)

    def update(self, ticket: Ticket) -> None:
        self._uow.staged[ticket.id] = (ticket.version, ticket)

    def for_borrower(self, borrower_id: str) -> list[Ticket]:
        return _newest_first([t for t in self._all() if t.borrower_id == borrower_id])

    def list(
        self, status: TicketStatus | None, before: TicketPosition | None, limit: int
    ) -> list[Ticket]:
        found = [t for t in self._all() if status is None or t.status is status]
        if before is not None:
            mark = (before.updated_at, str(before.ticket_id))
            found = [t for t in found if (t.updated_at, str(t.id)) < mark]
        return _newest_first(found)[:limit]

    def reference_taken(self, reference: str) -> bool:
        return any(t.reference == reference for t in self._all())


class _Outbox:
    def __init__(self, uow: InMemorySupportUnitOfWork) -> None:
        self._uow = uow

    def append(self, events: Sequence[DomainEvent]) -> None:
        self._uow.staged_events.extend(events)


class _Audit:
    def __init__(self, uow: InMemorySupportUnitOfWork) -> None:
        self._uow = uow

    def append(self, entry: AuditEntry) -> None:
        self._uow.staged_audit.append(entry)

    def for_ticket(self, ticket_id: UUID) -> list[AuditEntry]:
        with self._uow.store.lock:
            return [e for e in self._uow.store.state.audit if e.ticket_id == ticket_id]


class _Idempotency:
    def __init__(self, uow: InMemorySupportUnitOfWork) -> None:
        self._uow = uow

    def get(self, scope: str, key: str) -> IdempotencyRecord | None:
        with self._uow.store.lock:
            return self._uow.store.state.idempotency.get((scope, key))

    def put(self, scope: str, key: str, record: IdempotencyRecord) -> None:
        self._uow.staged_keys[(scope, key)] = record


class InMemorySupportUnitOfWork:
    def __init__(self, store: InMemorySupportStore) -> None:
        self.store = store
        self.staged: dict[UUID, tuple[int | None, Ticket]] = {}
        self.staged_events: list[DomainEvent] = []
        self.staged_audit: list[AuditEntry] = []
        self.staged_keys: dict[tuple[str, str], IdempotencyRecord] = {}
        self._tickets = _Tickets(self)
        self._outbox = _Outbox(self)
        self._audit = _Audit(self)
        self._idempotency = _Idempotency(self)

    @property
    def tickets(self) -> _Tickets:
        return self._tickets

    @property
    def outbox(self) -> _Outbox:
        return self._outbox

    @property
    def audit(self) -> _Audit:
        return self._audit

    @property
    def idempotency(self) -> _Idempotency:
        return self._idempotency

    def __enter__(self) -> Self:
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None:
        self._discard()

    def commit(self) -> None:
        state = self.store.state
        with self.store.lock:
            for ticket_id, (expected, _ticket) in self.staged.items():
                current = state.tickets.get(ticket_id)
                if expected is None and current is not None:
                    raise Conflict(f"ticket {ticket_id} already exists")
                if expected is not None and (current is None or current.version != expected):
                    raise Conflict(f"ticket {ticket_id} changed since it was read")
            after = dict(state.tickets)
            after.update({tid: ticket for tid, (_, ticket) in self.staged.items()})
            references = [t.reference for t in after.values()]
            if len(references) != len(set(references)):
                raise Conflict("ticket reference already taken")
            for expected, ticket in self.staged.values():
                active = sum(
                    1 for t in after.values() if t.borrower_id == ticket.borrower_id and t.is_active
                )
                if expected is None and active > MAX_ACTIVE_TICKETS:
                    raise Conflict("the borrower has too many open tickets")
            if any(key in state.idempotency for key in self.staged_keys):
                raise Conflict("idempotency key already used")
            for ticket_id, (_, ticket) in self.staged.items():
                ticket.version += 1
                stored = copy.deepcopy(ticket)
                stored.pull_events()
                state.tickets[ticket_id] = stored
            state.outbox.extend(self.staged_events)
            state.audit.extend(self.staged_audit)
            state.idempotency.update(self.staged_keys)
        self._discard()

    def _discard(self) -> None:
        self.staged.clear()
        self.staged_events.clear()
        self.staged_audit.clear()
        self.staged_keys.clear()
