"""In-memory adapters for tests and local development.

They keep the same guarantees the PostgreSQL adapter must keep (ADR 0003): a unit of work commits
application changes, outbox entries and idempotency records atomically, and rejects stale writes.
"""

from __future__ import annotations

import builtins
import threading
from collections.abc import Iterable, Sequence
from copy import deepcopy
from datetime import datetime
from types import TracebackType
from typing import Self
from uuid import UUID

from lending.origination.application.ports import BorrowerIdentity, BorrowerLimit
from lending.origination.application.queries import (
    ApplicationFilter,
    DecisionFact,
    Position,
    RecordedEvent,
    decode_cursor,
    encode_cursor,
)
from lending.origination.domain.loan_application import (
    OPEN_STATUSES,
    ApplicationStatus,
    LoanApplication,
    ProductTerms,
)
from lending.origination.infrastructure.event_payload import aggregate_id, to_json
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord
from lending.shared.domain.model import DomainEvent
from lending.shared.infrastructure.outbox_feed import InMemoryOutboxFeed


class InMemoryOriginationStore:
    def __init__(self) -> None:
        self.applications: dict[UUID, LoanApplication] = {}
        self.outbox: list[DomainEvent] = []
        self.idempotency: dict[tuple[str, str], IdempotencyRecord] = {}
        self.lock = threading.Lock()

    def unit_of_work(self) -> InMemoryUnitOfWork:
        return InMemoryUnitOfWork(self)

    def outbox_feed(self) -> InMemoryOutboxFeed:
        """Read-only access to committed events, for other contexts (ADR 0012)."""
        return InMemoryOutboxFeed(lambda: self.outbox, self.lock)


class _StagedApplications:
    def __init__(self, store: InMemoryOriginationStore) -> None:
        self._store = store
        # application id -> (application, version it was read at; None for a new application)
        self.staged: dict[UUID, tuple[LoanApplication, int | None]] = {}

    def get(self, application_id: UUID) -> LoanApplication | None:
        if application_id in self.staged:
            return self.staged[application_id][0]
        with self._store.lock:
            stored = self._store.applications.get(application_id)
            return deepcopy(stored) if stored is not None else None

    def add(self, application: LoanApplication) -> None:
        if application.id in self.staged:
            raise Conflict(f"application {application.id} already staged")
        self.staged[application.id] = (application, None)

    def update(self, application: LoanApplication) -> None:
        expected = self.staged.get(application.id, (application, application.version))[1]
        self.staged[application.id] = (application, expected)


class _Queries:
    """Reads committed state only, like the PostgreSQL adapter's queries."""

    def __init__(self, store: InMemoryOriginationStore) -> None:
        self._store = store

    def list(
        self, filter: ApplicationFilter, cursor: str | None, limit: int
    ) -> tuple[builtins.list[LoanApplication], str | None]:
        after = None if cursor is None else decode_cursor(cursor)
        with self._store.lock:
            candidates = [
                a
                for a in self._store.applications.values()
                if (filter.borrower_id is None or a.borrower_id == filter.borrower_id)
                and (not filter.statuses or a.status.value in filter.statuses)
                and (filter.assignee_id is None or a.assignee_id == filter.assignee_id)
                and (after is None or Position(a.submitted_at, a.id) < after)
            ]
            candidates.sort(key=lambda a: Position(a.submitted_at, a.id), reverse=True)
            page = deepcopy(candidates[: limit + 1])
        if len(page) <= limit:
            return page, None
        last = page[limit - 1]
        return page[:limit], encode_cursor(Position(last.submitted_at, last.id))

    def events(self, application_id: UUID) -> builtins.list[RecordedEvent]:
        with self._store.lock:
            mine = [e for e in self._store.outbox if aggregate_id(e) == application_id]
        return [
            RecordedEvent(event_type=e.event_type, occurred_at=e.occurred_at, payload=to_json(e))
            for e in mine
        ]

    def open_sla_deadlines(self) -> builtins.list[datetime]:
        with self._store.lock:
            return [
                a.sla_due_at for a in self._store.applications.values() if a.status in OPEN_STATUSES
            ]

    def decisions_since(self, since: datetime) -> builtins.list[DecisionFact]:
        with self._store.lock:
            return [
                DecisionFact(a.submitted_at, d.decided_at, d.outcome.value)
                for a in self._store.applications.values()
                if (d := a.decision) is not None and d.decided_at > since
            ]

    def submissions_since(self, since: datetime) -> builtins.list[datetime]:
        with self._store.lock:
            return [
                a.submitted_at for a in self._store.applications.values() if a.submitted_at > since
            ]

    def offers_due(self, now: datetime) -> builtins.list[UUID]:
        with self._store.lock:
            return [
                a.id
                for a in self._store.applications.values()
                if a.status is ApplicationStatus.APPROVED
                and a.offer is not None
                and a.offer.is_expired(now)
            ]


class _StagedIdempotency:
    def __init__(self, store: InMemoryOriginationStore) -> None:
        self._store = store
        self.staged: dict[tuple[str, str], IdempotencyRecord] = {}

    def get(self, scope: str, key: str) -> IdempotencyRecord | None:
        if (scope, key) in self.staged:
            return self.staged[(scope, key)]
        with self._store.lock:
            return self._store.idempotency.get((scope, key))

    def put(self, scope: str, key: str, record: IdempotencyRecord) -> None:
        self.staged[(scope, key)] = record


class _StagedOutbox:
    def __init__(self) -> None:
        self.staged: list[DomainEvent] = []

    def append(self, events: Sequence[DomainEvent]) -> None:
        self.staged.extend(events)


class InMemoryUnitOfWork:
    def __init__(self, store: InMemoryOriginationStore) -> None:
        self._store = store
        self.applications = _StagedApplications(store)
        self.queries = _Queries(store)
        self.idempotency = _StagedIdempotency(store)
        self.outbox = _StagedOutbox()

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
        store = self._store
        with store.lock:
            for app_id, (_, expected) in self.applications.staged.items():
                current = store.applications.get(app_id)
                if expected is None and current is not None:
                    raise Conflict(f"application {app_id} already exists")
                if expected is not None and (current is None or current.version != expected):
                    raise Conflict(f"application {app_id} was modified concurrently")
            for scope_key in self.idempotency.staged:
                if scope_key in store.idempotency:
                    raise Conflict("idempotency key was claimed by a concurrent request")

            for app_id, (application, _) in self.applications.staged.items():
                application.version += 1
                store.applications[app_id] = deepcopy(application)
            store.idempotency.update(self.idempotency.staged)
            store.outbox.extend(self.outbox.staged)
        self._discard()

    def _discard(self) -> None:
        self.applications.staged.clear()
        self.idempotency.staged.clear()
        self.outbox.staged.clear()


class InMemoryProductCatalog:
    def __init__(self, terms: Iterable[ProductTerms]) -> None:
        self._terms = {(t.product_id, t.version): t for t in terms}

    def get_terms(self, product_id: str, version: int) -> ProductTerms | None:
        return self._terms.get((product_id, version))


class InMemoryBorrowerIdentities:
    """`BorrowerIdentities` for tests: borrower id -> identity facts."""

    def __init__(self, identities: dict[str, BorrowerIdentity] | None = None) -> None:
        self.identities: dict[str, BorrowerIdentity] = dict(identities or {})

    def get(self, borrower_id: str) -> BorrowerIdentity | None:
        return self.identities.get(borrower_id)


class FixedBorrowingLimits:
    """Every borrower has `default` unless set in `by_borrower` (tests and local runs)."""

    def __init__(self, default: BorrowerLimit | None) -> None:
        self.default = default
        self.by_borrower: dict[str, BorrowerLimit | None] = {}

    def get(self, borrower_id: str) -> BorrowerLimit | None:
        return self.by_borrower.get(borrower_id, self.default)
