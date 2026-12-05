"""Ports the data-rights application service depends on (ADR 0013)."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import datetime
from types import TracebackType
from typing import Protocol, Self
from uuid import UUID

from lending.privacy.domain.data_request import DataRequest, RequestStatus
from lending.shared.application.ports import IdempotencyStore


class DataRequests(Protocol):
    def get(self, request_id: UUID) -> DataRequest | None: ...

    def add(self, request: DataRequest) -> None:
        """Stage a new request; commit fails with `Conflict` if the borrower already has an
        open request of the same kind (or the id exists)."""
        ...

    def update(self, request: DataRequest) -> None:
        """Stage a change; commit fails with `Conflict` if it changed since it was read."""
        ...

    def for_borrower(self, borrower_id: str) -> list[DataRequest]:
        """The borrower's requests, newest first."""
        ...

    def list(self, status: RequestStatus | None, limit: int) -> list[DataRequest]:
        """Requests for staff, the soonest due first, optionally of one status."""
        ...


@dataclass(frozen=True, slots=True)
class AuditEntry:
    """Who did what to which request; committed in the same transaction as the change."""

    occurred_at: datetime
    actor_id: str
    action: str
    request_id: UUID
    borrower_id: str
    detail: Mapping[str, str] = field(default_factory=dict)


class AuditLog(Protocol):
    def append(self, entry: AuditEntry) -> None: ...

    def for_request(self, request_id: UUID) -> list[AuditEntry]:
        """Committed entries for one request, oldest first."""
        ...


class UnitOfWork(Protocol):
    """Requests, audit entries and idempotency records commit together or not at all."""

    @property
    def data_requests(self) -> DataRequests: ...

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
