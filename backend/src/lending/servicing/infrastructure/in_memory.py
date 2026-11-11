"""In-memory servicing store for tests and development; lost on restart."""

from __future__ import annotations

import copy
import threading
from collections.abc import Sequence
from dataclasses import dataclass, field
from types import TracebackType
from typing import Self
from uuid import UUID

from lending.servicing.domain.loan import Loan
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord
from lending.shared.domain.model import DomainEvent
from lending.shared.infrastructure.outbox_feed import InMemoryOutboxFeed


@dataclass
class _State:
    loans: dict[UUID, Loan] = field(default_factory=dict)
    idempotency: dict[tuple[str, str], IdempotencyRecord] = field(default_factory=dict)
    outbox: list[DomainEvent] = field(default_factory=list)


class InMemoryServicingStore:
    def __init__(self) -> None:
        self.state = _State()
        self.lock = threading.Lock()

    def unit_of_work(self) -> InMemoryServicingUnitOfWork:
        return InMemoryServicingUnitOfWork(self)

    def outbox_feed(self) -> InMemoryOutboxFeed:
        """Read-only access to committed events, for other contexts (ADR 0012)."""
        return InMemoryOutboxFeed(lambda: self.state.outbox, self.lock)


class _Loans:
    def __init__(self, uow: InMemoryServicingUnitOfWork) -> None:
        self._uow = uow

    def get(self, loan_id: UUID) -> Loan | None:
        stored = self._uow.store.state.loans.get(loan_id)
        if stored is None:
            return None
        loan = copy.deepcopy(stored)
        self._uow.read_versions[loan_id] = loan.version
        return loan

    def add(self, loan: Loan) -> None:
        self._uow.staged[loan.id] = (None, loan)

    def update(self, loan: Loan) -> None:
        self._uow.staged[loan.id] = (self._uow.read_versions.get(loan.id, loan.version), loan)

    def for_borrower(self, borrower_id: str) -> list[Loan]:
        found = [
            copy.deepcopy(loan)
            for loan in self._uow.store.state.loans.values()
            if loan.borrower_id == borrower_id
        ]
        return sorted(found, key=lambda loan: loan.opened_at, reverse=True)

    def with_open_payments(self) -> list[UUID]:
        return [
            loan.id
            for loan in self._uow.store.state.loans.values()
            if any(a.open for a in (*loan.payouts, *loan.repayments))
        ]

    def with_repayment(self, payment_id: UUID) -> UUID | None:
        for loan in self._uow.store.state.loans.values():
            if any(r.id == payment_id for r in loan.repayments):
                return loan.id
        return None

    def all_loans(self, status: str | None = None) -> list[Loan]:
        found = [
            copy.deepcopy(loan)
            for loan in self._uow.store.state.loans.values()
            if status is None or loan.status.value == status
        ]
        return sorted(found, key=lambda loan: loan.opened_at, reverse=True)

    def list(self, status: str | None, limit: int, borrower_id: str | None = None) -> list[Loan]:
        found = [
            loan
            for loan in self.all_loans(status)
            if borrower_id is None or loan.borrower_id == borrower_id
        ]
        return found[:limit]


class _Idempotency:
    def __init__(self, uow: InMemoryServicingUnitOfWork) -> None:
        self._uow = uow

    def get(self, scope: str, key: str) -> IdempotencyRecord | None:
        return self._uow.store.state.idempotency.get((scope, key))

    def put(self, scope: str, key: str, record: IdempotencyRecord) -> None:
        self._uow.staged_keys[(scope, key)] = record


class _Outbox:
    def __init__(self, uow: InMemoryServicingUnitOfWork) -> None:
        self._uow = uow

    def append(self, events: Sequence[DomainEvent]) -> None:
        self._uow.staged_events.extend(events)


class InMemoryServicingUnitOfWork:
    def __init__(self, store: InMemoryServicingStore) -> None:
        self.store = store
        self.read_versions: dict[UUID, int] = {}
        self.staged: dict[UUID, tuple[int | None, Loan]] = {}
        self.staged_keys: dict[tuple[str, str], IdempotencyRecord] = {}
        self.staged_events: list[DomainEvent] = []
        self.loans = _Loans(self)
        self.idempotency = _Idempotency(self)
        self.outbox = _Outbox(self)

    def __enter__(self) -> Self:
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None:
        self.staged.clear()
        self.staged_keys.clear()
        self.staged_events.clear()

    def commit(self) -> None:
        state = self.store.state
        with self.store.lock:
            for loan_id, (expected, _) in self.staged.items():
                current = state.loans.get(loan_id)
                if expected is None and current is not None:
                    raise Conflict(f"loan {loan_id} already exists")
                if expected is not None and (current is None or current.version != expected):
                    raise Conflict(f"loan {loan_id} changed since it was read")
            if any(key in state.idempotency for key in self.staged_keys):
                raise Conflict("idempotency key already used")
            for loan_id, (_, loan) in self.staged.items():
                loan.version += 1
                stored = copy.deepcopy(loan)
                stored.pull_events()
                state.loans[loan_id] = stored
            state.idempotency.update(self.staged_keys)
            state.outbox.extend(self.staged_events)
        self.staged.clear()
        self.staged_keys.clear()
        self.staged_events.clear()
