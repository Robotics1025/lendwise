"""In-memory data-rights storage for tests and local development; lost on restart.

Same guarantees as PostgreSQL: writes are staged and applied atomically at commit, a stale
update or a second open request of one kind raises `Conflict`, and audit entries only land with
the change they describe.
"""

from __future__ import annotations

import copy
import threading
from dataclasses import dataclass, field
from types import TracebackType
from typing import Self
from uuid import UUID

from lending.privacy.application.ports import AuditEntry
from lending.privacy.domain.data_request import DataRequest, RequestStatus
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord


@dataclass
class _State:
    requests: dict[UUID, DataRequest] = field(default_factory=dict)
    audit: list[AuditEntry] = field(default_factory=list)
    idempotency: dict[tuple[str, str], IdempotencyRecord] = field(default_factory=dict)


class InMemoryPrivacyStore:
    def __init__(self) -> None:
        self.state = _State()
        self.lock = threading.Lock()

    def unit_of_work(self) -> InMemoryPrivacyUnitOfWork:
        return InMemoryPrivacyUnitOfWork(self)


class _Requests:
    def __init__(self, uow: InMemoryPrivacyUnitOfWork) -> None:
        self._uow = uow

    def _all(self) -> list[DataRequest]:
        with self._uow.store.lock:
            return [copy.deepcopy(r) for r in self._uow.store.state.requests.values()]

    def get(self, request_id: UUID) -> DataRequest | None:
        with self._uow.store.lock:
            stored = self._uow.store.state.requests.get(request_id)
            return None if stored is None else copy.deepcopy(stored)

    def add(self, request: DataRequest) -> None:
        self._uow.staged[request.id] = (None, request)

    def update(self, request: DataRequest) -> None:
        self._uow.staged[request.id] = (request.version, request)

    def for_borrower(self, borrower_id: str) -> list[DataRequest]:
        found = [r for r in self._all() if r.borrower_id == borrower_id]
        return sorted(found, key=lambda r: (r.created_at, str(r.id)), reverse=True)

    def list(self, status: RequestStatus | None, limit: int) -> list[DataRequest]:
        found = [r for r in self._all() if status is None or r.status is status]
        return sorted(found, key=lambda r: (r.due_at, str(r.id)))[:limit]


class _Audit:
    def __init__(self, uow: InMemoryPrivacyUnitOfWork) -> None:
        self._uow = uow

    def append(self, entry: AuditEntry) -> None:
        self._uow.staged_audit.append(entry)

    def for_request(self, request_id: UUID) -> list[AuditEntry]:
        with self._uow.store.lock:
            return [e for e in self._uow.store.state.audit if e.request_id == request_id]


class _Idempotency:
    def __init__(self, uow: InMemoryPrivacyUnitOfWork) -> None:
        self._uow = uow

    def get(self, scope: str, key: str) -> IdempotencyRecord | None:
        with self._uow.store.lock:
            return self._uow.store.state.idempotency.get((scope, key))

    def put(self, scope: str, key: str, record: IdempotencyRecord) -> None:
        self._uow.staged_keys[(scope, key)] = record


class InMemoryPrivacyUnitOfWork:
    def __init__(self, store: InMemoryPrivacyStore) -> None:
        self.store = store
        self.staged: dict[UUID, tuple[int | None, DataRequest]] = {}
        self.staged_audit: list[AuditEntry] = []
        self.staged_keys: dict[tuple[str, str], IdempotencyRecord] = {}
        self._requests = _Requests(self)
        self._audit = _Audit(self)
        self._idempotency = _Idempotency(self)

    @property
    def data_requests(self) -> _Requests:
        return self._requests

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
            for request_id, (expected, _request) in self.staged.items():
                current = state.requests.get(request_id)
                if expected is None and current is not None:
                    raise Conflict(f"data request {request_id} already exists")
                if expected is not None and (current is None or current.version != expected):
                    raise Conflict(f"data request {request_id} changed since it was read")
            after = dict(state.requests)
            after.update({rid: request for rid, (_, request) in self.staged.items()})
            open_kinds = [(r.borrower_id, r.kind) for r in after.values() if r.is_open]
            if len(open_kinds) != len(set(open_kinds)):
                raise Conflict("the borrower already has an open request of this kind")
            if any(key in state.idempotency for key in self.staged_keys):
                raise Conflict("idempotency key already used")
            for request_id, (_, request) in self.staged.items():
                request.version += 1
                stored = copy.deepcopy(request)
                stored.pull_events()
                state.requests[request_id] = stored
            state.audit.extend(self.staged_audit)
            state.idempotency.update(self.staged_keys)
        self._discard()

    def _discard(self) -> None:
        self.staged.clear()
        self.staged_audit.clear()
        self.staged_keys.clear()
