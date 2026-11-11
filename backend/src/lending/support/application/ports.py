"""Ports the support application service depends on (ADR 0016)."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import datetime
from types import TracebackType
from typing import Protocol, Self
from uuid import UUID

from lending.shared.application.ports import IdempotencyStore, Outbox
from lending.support.domain.ticket import Ticket, TicketStatus


@dataclass(frozen=True, slots=True)
class TicketPosition:
    """Where a staff page ended: the last ticket's activity time and id."""

    updated_at: datetime
    ticket_id: UUID


class Tickets(Protocol):
    def get(self, ticket_id: UUID) -> Ticket | None: ...

    def add(self, ticket: Ticket) -> None:
        """Stage a new ticket; commit fails with `Conflict` if the id or reference exists, or
        if the borrower would then have more than `MAX_ACTIVE_TICKETS` open tickets."""
        ...

    def update(self, ticket: Ticket) -> None:
        """Stage a change (new messages, status, read markers); commit fails with `Conflict`
        if the ticket changed since it was read."""
        ...

    def for_borrower(self, borrower_id: str) -> list[Ticket]:
        """The borrower's tickets, the most recent activity first."""
        ...

    def list(
        self, status: TicketStatus | None, before: TicketPosition | None, limit: int
    ) -> list[Ticket]:
        """Tickets for staff, the most recent activity first, after `before`."""
        ...

    def reference_taken(self, reference: str) -> bool: ...


@dataclass(frozen=True, slots=True)
class AuditEntry:
    """A staff action on a ticket; committed in the same transaction as the change."""

    occurred_at: datetime
    actor_id: str
    action: str
    ticket_id: UUID
    borrower_id: str
    detail: Mapping[str, str] = field(default_factory=dict)


class AuditLog(Protocol):
    def append(self, entry: AuditEntry) -> None: ...

    def for_ticket(self, ticket_id: UUID) -> list[AuditEntry]:
        """Committed entries for one ticket, oldest first."""
        ...


class UnitOfWork(Protocol):
    """Tickets, outbox events, audit entries and idempotency records commit together."""

    @property
    def tickets(self) -> Tickets: ...

    @property
    def outbox(self) -> Outbox: ...

    @property
    def audit(self) -> AuditLog: ...

    @property
    def idempotency(self) -> IdempotencyStore: ...

    def __enter__(self) -> Self: ...

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None: ...

    def commit(self) -> None: ...
