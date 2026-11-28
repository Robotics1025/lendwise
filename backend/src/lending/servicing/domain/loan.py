"""Loan aggregate: payout, activation, repayments and closing (ADR 0004, ADR 0010).

    awaiting_payout --payout succeeded--> active --fully repaid--> repaid
          |  ^
          |  +-- payout released again (after a failure, or when payouts were held)
          +--payout failed--> payout_failed

A loan is active only after its payout is verified, never on a provider acknowledgement.
A payout whose outcome is unknown stays unknown until the provider confirms it; it is never
retried blindly. Every money movement posts a balanced journal entry; nothing is deleted.
A late fee (ADR 0033) is charged once for each weekly payment that is missed: the loan's
`late_fee_percent` of that payment, posted to fee income. Payments cover late fees first, then
the weekly payments in order.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from enum import StrEnum
from uuid import UUID

from lending.shared.domain.calendar import kampala_date
from lending.shared.domain.mobile_money import UnsupportedNumber, normalise_mobile_money_number
from lending.shared.domain.model import (
    AggregateRoot,
    DomainError,
    DomainEvent,
    StateConflict,
    require_utc,
)
from lending.shared.domain.money import Money


class InvalidLoan(DomainError):
    pass


# Smallest part-repayment, per currency: below it the provider's charges outweigh the payment.
# Paying off the whole balance is always allowed, even when it is smaller. An operational
# limit, not lending policy.
MIN_PART_REPAYMENT = {"UGX": Decimal(500)}


class RepaymentBelowMinimum(InvalidLoan):
    def __init__(self, minimum: Money) -> None:
        super().__init__(
            f"pay at least {minimum.currency} {minimum.amount:,}, or the whole balance"
        )
        self.minimum = minimum


class LoanStatus(StrEnum):
    AWAITING_PAYOUT = "awaiting_payout"
    PAYOUT_FAILED = "payout_failed"
    ACTIVE = "active"
    REPAID = "repaid"


class AttemptStatus(StrEnum):
    HELD = "held"  # payouts are switched off; nothing was sent
    PENDING = "pending"  # the provider accepted the request; money has not moved yet
    SUCCEEDED = "succeeded"
    FAILED = "failed"
    UNKNOWN = "unknown"  # a timeout or unclear answer: reconcile, never retry blindly


FINAL = frozenset({AttemptStatus.SUCCEEDED, AttemptStatus.FAILED})

# How a repayment is paid (ADR 0015, ADR 0017). Payouts always go to mobile money.
MOBILE_MONEY = "mobile_money"
CARD = "card"
PAYMENT_METHODS = frozenset({MOBILE_MONEY, CARD})
# A card checkout the borrower has not paid within this time is failed ("checkout expired").
CARD_CHECKOUT_EXPIRY = timedelta(minutes=30)


class Outcome(StrEnum):
    REPAID_ON_TIME = "repaid_on_time"
    REPAID_LATE = "repaid_late"


# Ledger accounts.
RECEIVABLE = "loans_receivable"
FLOAT = "mobile_money_float"
FEE_INCOME = "fee_income"
UNEARNED_INTEREST = "unearned_interest"


@dataclass(frozen=True, slots=True)
class Instalment:
    number: int
    due_date: date
    amount: Money


@dataclass(frozen=True, slots=True)
class JournalLine:
    account: str
    debit: Money
    credit: Money


@dataclass(frozen=True, slots=True)
class JournalEntry:
    """A balanced posting. Corrections post a reversing entry; entries are never removed."""

    id: str
    posted_at: datetime
    memo: str
    lines: tuple[JournalLine, ...]

    def __post_init__(self) -> None:
        object.__setattr__(self, "posted_at", require_utc(self.posted_at, "posted_at"))
        if len(self.lines) < 2:
            raise InvalidLoan("a journal entry needs at least two lines")
        currencies = {line.debit.currency for line in self.lines} | {
            line.credit.currency for line in self.lines
        }
        if len(currencies) != 1:
            raise InvalidLoan("a journal entry uses one currency")
        debits = sum((line.debit.amount for line in self.lines), start=0)
        credits = sum((line.credit.amount for line in self.lines), start=0)
        if debits != credits:
            raise InvalidLoan(f"journal entry {self.id} is not balanced")


def checked_msisdn(msisdn: str) -> str:
    """A new attempt's number: an MTN or Airtel Uganda number, as +256XXXXXXXXX (ADR 0022).

    Checked when an attempt is created, not when stored attempts load, so older rows still read.
    """
    try:
        return normalise_mobile_money_number(msisdn)
    except UnsupportedNumber as error:
        raise InvalidLoan(f"payment number: {error}") from None


@dataclass(slots=True)
class PaymentAttempt:
    """One request to the mobile money provider: a payout or a repayment collection."""

    id: UUID
    kind: str  # "payout" or "repayment"
    amount: Money
    msisdn: str
    status: AttemptStatus
    created_at: datetime
    updated_at: datetime
    method: str = MOBILE_MONEY
    # The provider's hosted card page (card repayments only); card numbers never reach us.
    checkout_url: str | None = None
    # Why a payment failed, when we know more than the provider's "failed".
    reason: str | None = None

    @property
    def open(self) -> bool:
        return self.status not in FINAL

    def checkout_expired(self, now: datetime) -> bool:
        return self.method == CARD and now >= self.created_at + CARD_CHECKOUT_EXPIRY


@dataclass(frozen=True, kw_only=True)
class LoanActivated(DomainEvent):
    """The payout was verified with the provider (ADR 0004 `DisbursementVerified`)."""

    loan_id: UUID
    borrower_id: str
    amount_sent: Money


@dataclass(frozen=True, kw_only=True)
class PayoutFailed(DomainEvent):
    loan_id: UUID
    borrower_id: str


@dataclass(frozen=True, kw_only=True)
class RepaymentReceived(DomainEvent):
    loan_id: UUID
    borrower_id: str
    amount: Money
    balance: Money


@dataclass(frozen=True, kw_only=True)
class RepaymentFlagged(DomainEvent):
    """A repayment the provider reported in a way we cannot credit (e.g. a different amount).

    The attempt is failed and nothing is credited; staff must look at it with the provider.
    """

    loan_id: UUID
    borrower_id: str
    payment_id: UUID
    reason: str


@dataclass(frozen=True, kw_only=True)
class LoanRepaid(DomainEvent):
    loan_id: UUID
    borrower_id: str
    outcome: Outcome


@dataclass(frozen=True, kw_only=True)
class LateFeeCharged(DomainEvent):
    loan_id: UUID
    borrower_id: str
    instalment: int
    amount: Money
    balance: Money


LATE_FEE_MAX_PERCENT = Decimal(30)


@dataclass(slots=True)
class LoanTerms:
    """What the borrower accepted, copied from the offer and never changed afterwards."""

    product_id: str
    principal: Money
    amount_received: Money
    fees: Money
    total_interest: Money
    total_repayable: Money
    accepted_at: datetime
    instalments: tuple[Instalment, ...]
    # Percent of a missed weekly payment charged once when it is missed (ADR 0033); 0 = none.
    late_fee_percent: Decimal = Decimal(0)

    def __post_init__(self) -> None:
        self.accepted_at = require_utc(self.accepted_at, "accepted_at")
        if not 0 <= self.late_fee_percent <= LATE_FEE_MAX_PERCENT:
            raise InvalidLoan(f"a late fee must be between 0 and {LATE_FEE_MAX_PERCENT}%")
        currency = self.principal.currency
        amounts = (self.amount_received, self.fees, self.total_interest, self.total_repayable)
        if any(m.currency != currency for m in amounts) or any(
            i.amount.currency != currency for i in self.instalments
        ):
            raise InvalidLoan("loan amounts must share one currency")
        if not self.instalments:
            raise InvalidLoan("a loan needs at least one instalment")
        if self.amount_received.amount <= 0 or self.total_repayable.amount <= 0:
            raise InvalidLoan("a loan sends and expects a positive amount")
        if self.amount_received + self.fees != self.principal:
            raise InvalidLoan("amount received plus fees must equal the principal")
        if self.principal + self.total_interest != self.total_repayable:
            raise InvalidLoan("principal plus interest must equal the total repayable")
        scheduled = sum((i.amount.amount for i in self.instalments), start=0)
        if scheduled != self.total_repayable.amount:
            raise InvalidLoan("instalments must add up to the total repayable")


class Loan(AggregateRoot):
    def __init__(
        self,
        *,
        id: UUID,
        borrower_id: str,
        terms: LoanTerms,
        status: LoanStatus,
        opened_at: datetime,
        payouts: list[PaymentAttempt],
        repayments: list[PaymentAttempt] | None = None,
        journal: list[JournalEntry] | None = None,
        activated_at: datetime | None = None,
        closed_at: datetime | None = None,
        version: int = 0,
    ) -> None:
        super().__init__()
        if not borrower_id:
            raise InvalidLoan("a loan needs a borrower")
        if not payouts:
            raise InvalidLoan("a loan has at least one payout attempt")
        self.id = id
        self.borrower_id = borrower_id
        self.terms = terms
        self.status = status
        self.opened_at = require_utc(opened_at, "opened_at")
        self.payouts = payouts
        self.repayments = repayments if repayments is not None else []
        self.journal = journal if journal is not None else []
        self.activated_at = activated_at
        self.closed_at = closed_at
        self.version = version

    @classmethod
    def open(
        cls,
        *,
        id: UUID,
        borrower_id: str,
        terms: LoanTerms,
        payout_id: UUID,
        msisdn: str,
        payouts_enabled: bool,
        at: datetime,
    ) -> Loan:
        at = require_utc(at, "at")
        payout = PaymentAttempt(
            id=payout_id,
            kind="payout",
            amount=terms.amount_received,
            msisdn=checked_msisdn(msisdn),
            status=AttemptStatus.PENDING if payouts_enabled else AttemptStatus.HELD,
            created_at=at,
            updated_at=at,
        )
        return cls(
            id=id,
            borrower_id=borrower_id,
            terms=terms,
            status=LoanStatus.AWAITING_PAYOUT,
            opened_at=at,
            payouts=[payout],
        )

    # --- Reads -------------------------------------------------------------------------

    @property
    def currency(self) -> str:
        return self.terms.principal.currency

    @property
    def payout(self) -> PaymentAttempt:
        return self.payouts[-1]

    @property
    def paid(self) -> Money:
        total = sum(
            (r.amount.amount for r in self.repayments if r.status is AttemptStatus.SUCCEEDED),
            start=0,
        )
        return Money.of(total, self.currency)

    @property
    def late_fees(self) -> Money:
        """Late fees charged so far (each one is a journal entry)."""
        total = sum(
            (
                line.credit.amount
                for e in self.journal
                if ":late-fee:" in e.id
                for line in e.lines
                if line.account == FEE_INCOME
            ),
            start=Decimal(0),
        )
        return Money.of(total, self.currency)

    @property
    def balance(self) -> Money:
        return self.terms.total_repayable + self.late_fees - self.paid

    def _covered(self) -> Decimal:
        """What payments have covered of the weekly payments, after late fees."""
        return max(self.paid.amount - self.late_fees.amount, Decimal(0))

    @property
    def open_repayment(self) -> PaymentAttempt | None:
        return next((r for r in self.repayments if r.open), None)

    def next_instalment(self) -> Instalment | None:
        """The first instalment not yet covered by what was paid."""
        covered = self._covered()
        for instalment in self.terms.instalments:
            if covered < instalment.amount.amount:
                return instalment
            covered -= instalment.amount.amount
        return None

    def amount_due_by(self, day: date) -> Money:
        """What should have been paid by `day` and was not."""
        due = sum((i.amount.amount for i in self.terms.instalments if i.due_date <= day), start=0)
        owed = Decimal(due) + self.late_fees.amount - self.paid.amount
        return Money.of(max(owed, Decimal(0)), self.currency)

    def charge_late_fees(self, today: date, at: datetime) -> int:
        """Charge the late fee for each weekly payment that fell due before `today` (Kampala)
        and is not covered, once per payment. Returns how many fees were charged."""
        at = require_utc(at, "at")
        pct = self.terms.late_fee_percent
        if self.status is not LoanStatus.ACTIVE or pct <= 0:
            return 0
        charged = 0
        due_so_far = Decimal(0)
        for instalment in self.terms.instalments:
            if instalment.due_date >= today:
                break
            due_so_far += instalment.amount.amount
            entry_id = f"{self.id}:late-fee:{instalment.number}"
            if self._covered() >= due_so_far or any(e.id == entry_id for e in self.journal):
                continue
            fee = (instalment.amount.amount * pct / 100).quantize(Decimal(1), ROUND_HALF_UP)
            if fee <= 0:
                continue
            amount = Money.of(fee, self.currency)
            zero = Money.of(0, self.currency)
            self._post(
                entry_id,
                at,
                f"Late fee for weekly payment {instalment.number}",
                (JournalLine(RECEIVABLE, amount, zero), JournalLine(FEE_INCOME, zero, amount)),
            )
            self._record(
                LateFeeCharged(
                    occurred_at=at,
                    loan_id=self.id,
                    borrower_id=self.borrower_id,
                    instalment=instalment.number,
                    amount=amount,
                    balance=self.balance,
                )
            )
            charged += 1
        return charged

    def days_overdue(self, today: date) -> int:
        if self.status is not LoanStatus.ACTIVE:
            return 0
        upcoming = self.next_instalment()
        if upcoming is None or upcoming.due_date >= today:
            return 0
        return (today - upcoming.due_date).days

    def attempt(self, attempt_id: UUID) -> PaymentAttempt:
        for item in (*self.payouts, *self.repayments):
            if item.id == attempt_id:
                return item
        raise InvalidLoan(f"payment {attempt_id} is not part of loan {self.id}")

    # --- Payout --------------------------------------------------------------------------

    def release_payout(self, payout_id: UUID, at: datetime) -> PaymentAttempt:
        """Send (again) a payout that was held, or that the provider said failed."""
        at = require_utc(at, "at")
        current = self.payout
        if current.status is AttemptStatus.HELD:
            current.status, current.updated_at = AttemptStatus.PENDING, at
            return current
        if self.status is not LoanStatus.PAYOUT_FAILED:
            raise StateConflict(f"loan is {self.status.value}; its payout cannot be sent again")
        attempt = PaymentAttempt(
            payout_id,
            "payout",
            self.terms.amount_received,
            current.msisdn,
            AttemptStatus.PENDING,
            at,
            at,
        )
        self.payouts.append(attempt)
        self.status = LoanStatus.AWAITING_PAYOUT
        return attempt

    def payout_update(self, payout_id: UUID, status: AttemptStatus, at: datetime) -> None:
        at = require_utc(at, "at")
        payout = self.payout
        if payout.id != payout_id or not payout.open or status is AttemptStatus.HELD:
            return  # stale or repeated provider news changes nothing
        payout.status, payout.updated_at = status, at
        if status is AttemptStatus.SUCCEEDED:
            self._activate(at)
        elif status is AttemptStatus.FAILED:
            self.status = LoanStatus.PAYOUT_FAILED
            self._record(
                PayoutFailed(occurred_at=at, loan_id=self.id, borrower_id=self.borrower_id)
            )

    def _activate(self, at: datetime) -> None:
        t = self.terms
        zero = Money.of(0, self.currency)
        self._post(
            f"{self.id}:disbursement",
            at,
            "Loan paid out",
            (
                JournalLine(RECEIVABLE, t.total_repayable, zero),
                JournalLine(FLOAT, zero, t.amount_received),
                JournalLine(FEE_INCOME, zero, t.fees),
                JournalLine(UNEARNED_INTEREST, zero, t.total_interest),
            ),
        )
        self.status, self.activated_at = LoanStatus.ACTIVE, at
        self._record(
            LoanActivated(
                occurred_at=at,
                loan_id=self.id,
                borrower_id=self.borrower_id,
                amount_sent=t.amount_received,
            )
        )

    # --- Repayments ----------------------------------------------------------------------

    def start_repayment(
        self,
        attempt_id: UUID,
        amount: Money,
        msisdn: str,
        at: datetime,
        method: str = MOBILE_MONEY,
    ) -> PaymentAttempt:
        """Start a repayment. A card repayment has no number (`msisdn` is empty)."""
        at = require_utc(at, "at")
        if method not in PAYMENT_METHODS:
            raise InvalidLoan(f"method must be one of {sorted(PAYMENT_METHODS)}")
        if (method == CARD) != (msisdn == ""):
            raise InvalidLoan("a card repayment has no number; a mobile money one needs one")
        if method != CARD:
            msisdn = checked_msisdn(msisdn)
        if self.status is not LoanStatus.ACTIVE:
            raise StateConflict(f"loan is {self.status.value}; it takes no repayments")
        if self.open_repayment is not None:
            raise StateConflict("a repayment is already waiting for your approval")
        if amount.currency != self.currency or amount.amount <= 0:
            raise InvalidLoan("repay a positive amount in the loan currency")
        if amount > self.balance:
            raise InvalidLoan(f"you owe {self.currency} {self.balance.amount}; pay at most that")
        minimum = MIN_PART_REPAYMENT.get(self.currency)
        if minimum is not None and amount.amount < minimum and amount != self.balance:
            raise RepaymentBelowMinimum(Money(minimum, self.currency))
        attempt = PaymentAttempt(
            attempt_id, "repayment", amount, msisdn, AttemptStatus.PENDING, at, at, method
        )
        self.repayments.append(attempt)
        return attempt

    def checkout_ready(self, attempt_id: UUID, url: str, at: datetime) -> None:
        """The provider made a hosted checkout page for an open card repayment."""
        at = require_utc(at, "at")
        attempt = self.attempt(attempt_id)
        if attempt.method != CARD or not attempt.open or attempt.checkout_url is not None:
            return
        if not url:
            raise InvalidLoan("a checkout needs a link")
        attempt.checkout_url, attempt.updated_at = url, at

    def flag_repayment(self, attempt_id: UUID, reason: str, at: datetime) -> None:
        """Fail an open repayment the provider reported in a way we cannot credit."""
        at = require_utc(at, "at")
        attempt = self.attempt(attempt_id)
        if attempt.kind != "repayment" or not attempt.open:
            return
        attempt.status, attempt.updated_at, attempt.reason = AttemptStatus.FAILED, at, reason
        self._record(
            RepaymentFlagged(
                occurred_at=at,
                loan_id=self.id,
                borrower_id=self.borrower_id,
                payment_id=attempt.id,
                reason=reason,
            )
        )

    def repayment_update(
        self, attempt_id: UUID, status: AttemptStatus, at: datetime, reason: str | None = None
    ) -> None:
        at = require_utc(at, "at")
        attempt = self.attempt(attempt_id)
        if attempt.kind != "repayment" or not attempt.open or status is AttemptStatus.HELD:
            return
        attempt.status, attempt.updated_at = status, at
        if status is AttemptStatus.FAILED and reason is not None:
            attempt.reason = reason
        if status is not AttemptStatus.SUCCEEDED:
            return
        zero = Money.of(0, self.currency)
        self._post(
            f"{attempt.id}:repayment",
            at,
            "Repayment received",
            (
                JournalLine(FLOAT, attempt.amount, zero),
                JournalLine(RECEIVABLE, zero, attempt.amount),
            ),
        )
        self._record(
            RepaymentReceived(
                occurred_at=at,
                loan_id=self.id,
                borrower_id=self.borrower_id,
                amount=attempt.amount,
                balance=self.balance,
            )
        )
        if self.balance.amount == 0:
            self.status, self.closed_at = LoanStatus.REPAID, at
            last_due = self.terms.instalments[-1].due_date
            on_time = kampala_date(at) <= last_due
            outcome = Outcome.REPAID_ON_TIME if on_time else Outcome.REPAID_LATE
            self._record(
                LoanRepaid(
                    occurred_at=at, loan_id=self.id, borrower_id=self.borrower_id, outcome=outcome
                )
            )

    def _post(self, entry_id: str, at: datetime, memo: str, lines: tuple[JournalLine, ...]) -> None:
        if any(entry.id == entry_id for entry in self.journal):
            raise StateConflict(f"journal entry {entry_id} was already posted")
        self.journal.append(JournalEntry(entry_id, at, memo, lines))
