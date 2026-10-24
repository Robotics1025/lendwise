"""Ports the loan products application service depends on."""

from __future__ import annotations

from types import TracebackType
from typing import Protocol, Self

from lending.loan_products.domain.loan_product import LoanProduct
from lending.shared.application.ports import IdempotencyStore, Outbox


class LoanProductRepository(Protocol):
    def get(self, product_id: str) -> LoanProduct | None: ...

    def list_all(self) -> list[LoanProduct]:
        """Every stored product, ordered by id."""
        ...

    def add(self, product: LoanProduct) -> None: ...

    def update(self, product: LoanProduct) -> None:
        """Stage a change; commit fails if the stored version moved since it was read."""
        ...


class UnitOfWork(Protocol):
    """Products, outbox entries and idempotency records commit together or not at all."""

    @property
    def products(self) -> LoanProductRepository: ...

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
