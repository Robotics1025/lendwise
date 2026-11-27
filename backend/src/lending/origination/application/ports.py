"""Ports the origination application service depends on."""

from __future__ import annotations

import builtins
from dataclasses import dataclass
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
from lending.shared.domain.money import Money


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
    """Loan pricing by id and version: one level's price in one pricing version (ADR 0032),
    provided by the credit context."""

    def get_terms(self, product_id: str, version: int) -> ProductTerms | None: ...


@dataclass(frozen=True, slots=True)
class BorrowerIdentity:
    """A borrower's identity as the identity context reports it (ADR 0006)."""

    status: str  # not_started | in_progress | pending | verified | rejected
    nin: str | None
    date_of_birth: str | None  # YYYY-MM-DD
    mobile_money_number: str | None
    # Whether the borrower proved the number loans are paid to (sign-in phone or a verified
    # phone, ADR 0022). Identity's contract always says; the default serves older fakes.
    payout_number_proven: bool = True

    @property
    def submitted(self) -> bool:
        return self.status in ("pending", "verified")

    @property
    def verified(self) -> bool:
        return self.status == "verified"


class BorrowerIdentities(Protocol):
    """Identity facts of borrower accounts, provided by the identity context."""

    def get(self, borrower_id: str) -> BorrowerIdentity | None:
        """None when the borrower has no account."""
        ...


@dataclass(frozen=True, slots=True)
class BorrowerLimit:
    """A borrower's current borrowing limit as the credit context reports it (ADR 0007).

    `terms_id` and `terms_version` name the pricing of the borrower's level now (ADR 0032); an
    application must use exactly that pricing. None where pricing is not tied to the borrower.
    """

    limit: Money
    frozen: bool
    terms_id: str | None = None
    terms_version: int | None = None


class BorrowingLimits(Protocol):
    """Borrowers' current limits, provided by the credit context."""

    def get(self, borrower_id: str) -> BorrowerLimit | None:
        """None when no limit policy is in force."""
        ...


@dataclass(frozen=True, slots=True)
class StaffMember:
    """A staff account as the identity context reports it, for assigning applications."""

    id: str
    active: bool
    roles: frozenset[str]


class StaffDirectory(Protocol):
    """Staff accounts, provided by the identity context."""

    def get(self, staff_id: str) -> StaffMember | None:
        """None when no staff account has that id."""
        ...


class OpenLoans(Protocol):
    """Whether a borrower still has a loan being paid out or repaid (servicing's contract)."""

    def has_open_loan(self, borrower_id: str) -> bool: ...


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
