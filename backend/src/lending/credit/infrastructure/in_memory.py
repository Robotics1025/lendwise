"""In-memory adapters for tests and local development.

Same guarantees as the PostgreSQL adapter (ADR 0003): a unit of work commits the policy, limit
records, outbox entries and idempotency records atomically and rejects stale writes.
"""

from __future__ import annotations

import threading
from collections.abc import Sequence
from copy import deepcopy
from types import TracebackType
from typing import Self

from lending.credit.domain.ladder import BorrowerLimit
from lending.credit.domain.policy import LimitPolicy
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord
from lending.shared.domain.model import DomainEvent
from lending.shared.domain.money import Money
from lending.shared.infrastructure.outbox_feed import InMemoryOutboxFeed


class InMemoryCreditStore:
    def __init__(self) -> None:
        self.policy: LimitPolicy | None = None
        self.limits: dict[str, BorrowerLimit] = {}
        self.outbox: list[DomainEvent] = []
        self.idempotency: dict[tuple[str, str], IdempotencyRecord] = {}
        self.lock = threading.Lock()

    def unit_of_work(self) -> InMemoryUnitOfWork:
        return InMemoryUnitOfWork(self)

    def outbox_feed(self) -> InMemoryOutboxFeed:
        """Read-only access to committed events, for other contexts (ADR 0012)."""
        return InMemoryOutboxFeed(lambda: self.outbox, self.lock)


class _StagedPolicies:
    def __init__(self, store: InMemoryCreditStore) -> None:
        self._store = store
        # (policy, version it was read at; None when new)
        self.staged: tuple[LimitPolicy, int | None] | None = None
        self._read: LimitPolicy | None = None

    def get(self) -> LimitPolicy | None:
        if self.staged is not None:
            return self.staged[0]
        if self._read is None:
            with self._store.lock:
                stored = self._store.policy
                self._read = deepcopy(stored) if stored is not None else None
        return self._read

    def save(self, policy: LimitPolicy) -> None:
        if self.staged is not None and self.staged[0] is policy:
            return
        with self._store.lock:
            exists = self._store.policy is not None
        expected = policy.version if (exists or policy.version) else None
        self.staged = (policy, expected)


class _StagedLimits:
    def __init__(self, store: InMemoryCreditStore) -> None:
        self._store = store
        self.staged: dict[str, tuple[BorrowerLimit, int | None]] = {}

    def get(self, borrower_id: str) -> BorrowerLimit | None:
        if borrower_id in self.staged:
            return self.staged[borrower_id][0]
        with self._store.lock:
            stored = self._store.limits.get(borrower_id)
            return deepcopy(stored) if stored is not None else None

    def add(self, record: BorrowerLimit) -> None:
        if record.borrower_id in self.staged:
            raise Conflict(f"limit of {record.borrower_id} already staged")
        self.staged[record.borrower_id] = (record, None)

    def update(self, record: BorrowerLimit) -> None:
        expected = self.staged.get(record.borrower_id, (record, record.version))[1]
        self.staged[record.borrower_id] = (record, expected)

    def list_all(self) -> list[BorrowerLimit]:
        with self._store.lock:
            ids = sorted(self._store.limits)
        found = (self.get(borrower_id) for borrower_id in ids)
        return [record for record in found if record is not None]


class _StagedIdempotency:
    def __init__(self, store: InMemoryCreditStore) -> None:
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
    def __init__(self, store: InMemoryCreditStore) -> None:
        self._store = store
        self.policies = _StagedPolicies(store)
        self.limits = _StagedLimits(store)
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
            if self.policies.staged is not None:
                current = store.policy
                expected = self.policies.staged[1]
                if (expected is None) != (current is None) or (
                    current is not None and current.version != expected
                ):
                    raise Conflict("the limit policy was modified concurrently")
            for borrower_id, (_, expected_version) in self.limits.staged.items():
                stored = store.limits.get(borrower_id)
                if expected_version is None and stored is not None:
                    raise Conflict(f"limit of {borrower_id} already exists")
                if expected_version is not None and (
                    stored is None or stored.version != expected_version
                ):
                    raise Conflict(f"limit of {borrower_id} was modified concurrently")
            for scope_key in self.idempotency.staged:
                if scope_key in store.idempotency:
                    raise Conflict("idempotency key was claimed by a concurrent request")

            if self.policies.staged is not None:
                policy = self.policies.staged[0]
                policy.version += 1
                store.policy = deepcopy(policy)
            for borrower_id, (record, _) in self.limits.staged.items():
                record.version += 1
                record.take_unsaved()
                store.limits[borrower_id] = deepcopy(record)
            store.idempotency.update(self.idempotency.staged)
            store.outbox.extend(self.outbox.staged)
        self._discard()

    def _discard(self) -> None:
        self.policies.staged = None
        self.limits.staged.clear()
        self.idempotency.staged.clear()
        self.outbox.staged.clear()


class FixedCeiling:
    """A `ProductCeiling` with a fixed answer (tests)."""

    def __init__(self, ceiling: Money | None) -> None:
        self.ceiling = ceiling

    def highest_maximum(self) -> Money | None:
        return self.ceiling


class AllBorrowers:
    """A `BorrowerDirectory` that knows every id except those listed (tests)."""

    def __init__(self, unknown: frozenset[str] = frozenset()) -> None:
        self.unknown = unknown

    def is_borrower(self, borrower_id: str) -> bool:
        return borrower_id not in self.unknown
