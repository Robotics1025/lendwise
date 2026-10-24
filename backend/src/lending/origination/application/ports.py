"""Ports the origination application service depends on."""

from __future__ import annotations

from types import TracebackType
from typing import Protocol, Self
from uuid import UUID

from lending.origination.domain.loan_application import LoanApplication, ProductTerms
from lending.shared.application.ports import IdempotencyStore, Outbox


class LoanApplicationRepository(Protocol):
    def get(self, application_id: UUID) -> LoanApplication | None: ...

    def add(self, application: LoanApplication) -> None: ...

    def update(self, application: LoanApplication) -> None:
        """Stage a change; commit fails if the stored version moved since it was read."""
        ...


class ProductCatalog(Protocol):
    """Published product versions, provided by the loan products context."""

    def get_terms(self, product_id: str, version: int) -> ProductTerms | None: ...


class UnitOfWork(Protocol):
    """Applications, outbox entries and idempotency records commit together or not at all."""

    @property
    def applications(self) -> LoanApplicationRepository: ...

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
