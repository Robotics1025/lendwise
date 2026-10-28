"""Ports the credit application service depends on."""

from __future__ import annotations

from types import TracebackType
from typing import Protocol, Self

from lending.credit.domain.ladder import BorrowerLimit
from lending.credit.domain.policy import LimitPolicy
from lending.shared.application.ports import IdempotencyStore, Outbox
from lending.shared.domain.money import Money


class LimitPolicyRepository(Protocol):
    def get(self) -> LimitPolicy | None:
        """The lender's limit policy, or None before anything was drafted."""
        ...

    def save(self, policy: LimitPolicy) -> None:
        """Stage the policy; commit fails if it changed since it was read."""
        ...


class BorrowerLimitRepository(Protocol):
    def get(self, borrower_id: str) -> BorrowerLimit | None: ...

    def add(self, record: BorrowerLimit) -> None: ...

    def update(self, record: BorrowerLimit) -> None:
        """Stage a change; commit fails if the stored version moved since it was read."""
        ...

    def list_all(self) -> list[BorrowerLimit]:
        """Every borrower with a limit record, ordered by borrower id."""
        ...


class UnitOfWork(Protocol):
    """Policy, limits, outbox entries and idempotency records commit together or not at all."""

    @property
    def policies(self) -> LimitPolicyRepository: ...

    @property
    def limits(self) -> BorrowerLimitRepository: ...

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


class ProductCeiling(Protocol):
    """The highest maximum amount of any product open for applications (loan products)."""

    def highest_maximum(self) -> Money | None: ...


class BorrowerDirectory(Protocol):
    """Whether an id is a borrower account (identity context)."""

    def is_borrower(self, borrower_id: str) -> bool: ...
