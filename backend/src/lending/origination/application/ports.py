"""Ports the origination application service depends on."""

from __future__ import annotations

import builtins
from datetime import datetime
from types import TracebackType
from typing import Protocol, Self
from uuid import UUID

from lending.origination.application.queries import (
    ApplicationFilter,
    DecisionFact,
    RecordedEvent,
)
from lending.origination.domain.loan_application import LoanApplication, ProductTerms
from lending.shared.application.ports import IdempotencyStore, Outbox


class LoanApplicationRepository(Protocol):
    def get(self, application_id: UUID) -> LoanApplication | None: ...

    def add(self, application: LoanApplication) -> None: ...

    def update(self, application: LoanApplication) -> None:
        """Stage a change; commit fails if the stored version moved since it was read."""
        ...


class ApplicationQueries(Protocol):
    def list(
        self, filter: ApplicationFilter, cursor: str | None, limit: int
    ) -> tuple[builtins.list[LoanApplication], str | None]:
        """One page newest first (`submitted_at` desc, `id` desc) and the next page's cursor.

        Raises `InvalidRequest` for a cursor that does not decode.
        """
        ...

    def events(self, application_id: UUID) -> builtins.list[RecordedEvent]:
        """Committed outbox entries for one application, in the order they were recorded."""
        ...

    def open_sla_deadlines(self) -> builtins.list[datetime]:
        """`sla_due_at` of every submitted or in-review application."""
        ...

    def decisions_since(self, since: datetime) -> builtins.list[DecisionFact]: ...

    def submissions_since(self, since: datetime) -> builtins.list[datetime]: ...

    def offers_due(self, now: datetime) -> builtins.list[UUID]:
        """Approved applications whose offer expired at or before `now`."""
        ...


class ProductCatalog(Protocol):
    """Published product versions, provided by the loan products context."""

    def get_terms(self, product_id: str, version: int) -> ProductTerms | None: ...


class UnitOfWork(Protocol):
    """Applications, outbox entries and idempotency records commit together or not at all."""

    @property
    def applications(self) -> LoanApplicationRepository: ...

    @property
    def queries(self) -> ApplicationQueries: ...

    @property
    def outbox(self) -> Outbox: ...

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
