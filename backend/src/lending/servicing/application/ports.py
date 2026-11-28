"""Ports the servicing application service depends on (ADR 0004, ADR 0010)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from types import TracebackType
from typing import Protocol, Self
from uuid import UUID

from lending.servicing.domain.loan import AttemptStatus, Loan
from lending.shared.application.ports import IdempotencyStore, Outbox
from lending.shared.domain.money import Money


class LoanRepository(Protocol):
    def get(self, loan_id: UUID) -> Loan | None: ...

    def add(self, loan: Loan) -> None: ...

    def update(self, loan: Loan) -> None:
        """Stage a change; commit fails with `Conflict` if the loan changed since it was read."""
        ...

    def for_borrower(self, borrower_id: str) -> list[Loan]:
        """The borrower's loans, newest first."""
        ...

    def with_open_payments(self) -> list[UUID]:
        """Loans with a payout or repayment still waiting on the provider."""
        ...

    def with_repayment(self, payment_id: UUID) -> UUID | None:
        """The loan holding repayment attempt `payment_id`, if any."""
        ...

    def all_loans(self, status: str | None = None) -> list[Loan]:
        """Every loan (optionally of one status), newest first, for staff reports.

        Loads whole loans; fine at MVP volumes. Move reports to SQL aggregates as the book grows.
        """
        ...

    def list(self, status: str | None, limit: int, borrower_id: str | None = None) -> list[Loan]:
        """Loans for staff, newest first, optionally of one status and/or one borrower."""
        ...


class UnitOfWork(Protocol):
    """Loans, outbox entries and idempotency records commit together or not at all."""

    @property
    def loans(self) -> LoanRepository: ...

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


class MobileMoney(Protocol):
    """A mobile money provider. `reference` is our attempt id; the provider dedupes on it, so
    sending the same reference twice never moves money twice.

    `send` and `collect` return what the provider said. A timeout or unclear answer is
    `UNKNOWN`, never `FAILED`. `status` returns None when the provider never saw `reference`;
    `kind` ("payout" or "repayment") says which kind of request `reference` was.
    """

    def send(self, reference: str, msisdn: str, amount: Money) -> AttemptStatus: ...

    def collect(self, reference: str, msisdn: str, amount: Money) -> AttemptStatus: ...

    def status(self, reference: str, kind: str) -> AttemptStatus | None: ...


@dataclass(frozen=True, slots=True)
class CardCustomer:
    """Who pays on the hosted card page. `email` None: the adapter's fixed LendWise address."""

    name: str
    phone: str
    email: str | None = None


class CheckoutRefused(Exception):
    """The provider refused to create the checkout (a 4xx): nothing can be paid on it."""


class CheckoutUnavailable(Exception):
    """No card provider is configured; nothing was sent."""


class CardCheckout(Protocol):
    """A provider's hosted card checkout (ADR 0017). Card numbers never reach LendWise.

    `reference` is our attempt id (the provider's `tx_ref`). `start` returns the page to send
    the borrower to; it raises `CheckoutRefused` on a refusal, `CheckoutUnavailable` when no
    provider is configured, and anything else when the outcome is unclear (a timeout or 5xx).
    `status` returns what the provider says and the amount it reports, if any. A reference the
    provider has no transaction for yet is `PENDING`.
    """

    def start(self, reference: str, amount: Money, customer: CardCustomer) -> str: ...

    def status(self, reference: str) -> tuple[AttemptStatus, Money | None]: ...


@dataclass(frozen=True, slots=True)
class AcceptedInstalment:
    number: int
    due_date: str
    amount: str


@dataclass(frozen=True, slots=True)
class AcceptedOffer:
    """An offer the borrower accepted (origination), as primitives."""

    application_id: str
    borrower_id: str
    product_id: str
    currency: str
    principal: str
    amount_received: str
    fees: str
    total_interest: str
    total_repayable: str
    accepted_at: str
    instalments: tuple[AcceptedInstalment, ...]


class AcceptedOffers(Protocol):
    """Accepted offers, provided by the origination context."""

    def accepted(self, borrower_id: str | None) -> list[AcceptedOffer]: ...


class PayoutNumbers(Protocol):
    """The mobile money number a borrower proved by SMS (identity context)."""

    def number_for(self, borrower_id: str) -> str | None: ...


class LateFeePolicy(Protocol):
    """The late fee for a loan priced as `product_id` ("level-3"), in percent of a missed weekly
    payment, from the levels in force (credit context, ADR 0033). 0 when there is none."""

    def percent_for(self, product_id: str) -> Decimal: ...


class LoanOutcomes(Protocol):
    """Tells the credit context a loan closed, so the borrower's limit can grow."""

    def loan_closed(self, loan_id: str, borrower_id: str, outcome: str, at: datetime) -> None: ...
