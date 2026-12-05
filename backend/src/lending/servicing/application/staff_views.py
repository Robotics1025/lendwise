"""Staff read models for servicing (contract types `LoanDetail`, `StaffPayment`, `PaymentPage`,
`CollectionItem`, `CollectionPage` and `Portfolio`).

Mobile money numbers are personal data: staff without the `operations` role (who handle payouts)
see only their last three digits.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import date
from decimal import Decimal

from lending.servicing.application.views import LoanView
from lending.servicing.domain.loan import JournalEntry, Loan, LoanStatus, PaymentAttempt

# Days-overdue buckets, as (label, first day, last day or None for open-ended).
BUCKETS: tuple[tuple[str, int, int | None], ...] = (
    ("1-7", 1, 7),
    ("8-30", 8, 30),
    ("31+", 31, None),
)


def mask_msisdn(number: str) -> str:
    """Every character but the last three digits hidden, e.g. `*********456`."""
    return "*" * max(len(number) - 3, 0) + number[-3:]


def bucket_of(days_overdue: int) -> str | None:
    for label, low, high in BUCKETS:
        if days_overdue >= low and (high is None or days_overdue <= high):
            return label
    return None


def _amount(value: Decimal) -> str:
    return str(value)


@dataclass(frozen=True, slots=True)
class StaffPaymentView:
    """One payment attempt (payout or repayment) as staff see it, with its loan."""

    id: str
    loan_id: str
    borrower_id: str
    kind: str
    amount: str
    currency: str
    status: str
    msisdn: str
    created_at: str
    updated_at: str
    method: str = "mobile_money"
    reason: str | None = None  # why it failed, when known (e.g. "checkout expired")

    @classmethod
    def of(cls, loan: Loan, attempt: PaymentAttempt, *, full_numbers: bool) -> StaffPaymentView:
        return cls(
            id=str(attempt.id),
            loan_id=str(loan.id),
            borrower_id=loan.borrower_id,
            kind=attempt.kind,
            amount=_amount(attempt.amount.amount),
            currency=attempt.amount.currency,
            status=attempt.status.value,
            msisdn=attempt.msisdn if full_numbers else mask_msisdn(attempt.msisdn),
            created_at=attempt.created_at.isoformat(),
            updated_at=attempt.updated_at.isoformat(),
            method=attempt.method,
            reason=attempt.reason,
        )


@dataclass(frozen=True, slots=True)
class JournalLineView:
    account: str
    debit: str
    credit: str


@dataclass(frozen=True, slots=True)
class JournalEntryView:
    id: str
    posted_at: str
    memo: str
    currency: str
    lines: tuple[JournalLineView, ...]

    @classmethod
    def of(cls, entry: JournalEntry) -> JournalEntryView:
        return cls(
            id=entry.id,
            posted_at=entry.posted_at.isoformat(),
            memo=entry.memo,
            currency=entry.lines[0].debit.currency,
            lines=tuple(
                JournalLineView(
                    line.account, _amount(line.debit.amount), _amount(line.credit.amount)
                )
                for line in entry.lines
            ),
        )


def staff_loan_view(loan: Loan, today: date, *, full_numbers: bool) -> LoanView:
    view = LoanView.of(loan, today)
    return view if full_numbers else replace(view, pay_to=mask_msisdn(view.pay_to))


def attempts_newest_first(loan: Loan) -> list[PaymentAttempt]:
    return sorted((*loan.payouts, *loan.repayments), key=lambda a: a.created_at, reverse=True)


@dataclass(frozen=True, slots=True)
class LoanDetailView:
    """Contract type `LoanDetail`: the loan, every payment attempt and its journal."""

    loan: LoanView
    payments: tuple[StaffPaymentView, ...]
    journal: tuple[JournalEntryView, ...]

    @classmethod
    def of(cls, loan: Loan, today: date, *, full_numbers: bool) -> LoanDetailView:
        return cls(
            loan=staff_loan_view(loan, today, full_numbers=full_numbers),
            payments=tuple(
                StaffPaymentView.of(loan, a, full_numbers=full_numbers)
                for a in attempts_newest_first(loan)
            ),
            journal=tuple(JournalEntryView.of(e) for e in loan.journal),
        )


@dataclass(frozen=True, slots=True)
class PaymentPage:
    items: tuple[StaffPaymentView, ...]
    next_offset: int | None


@dataclass(frozen=True, slots=True)
class CollectionItemView:
    """An active loan with money overdue."""

    loan_id: str
    borrower_id: str
    currency: str
    days_overdue: int
    bucket: str
    amount_overdue: str
    balance: str
    next_due_date: str | None
    next_due_amount: str | None
    pay_to: str

    @classmethod
    def of(cls, loan: Loan, today: date, *, full_numbers: bool) -> CollectionItemView:
        view = staff_loan_view(loan, today, full_numbers=full_numbers)
        return cls(
            loan_id=view.id,
            borrower_id=view.borrower_id,
            currency=view.currency,
            days_overdue=view.days_overdue,
            bucket=bucket_of(view.days_overdue) or "",
            amount_overdue=view.amount_overdue,
            balance=view.balance,
            next_due_date=view.next_due_date,
            next_due_amount=view.next_due_amount,
            pay_to=view.pay_to,
        )


@dataclass(frozen=True, slots=True)
class CollectionPage:
    items: tuple[CollectionItemView, ...]
    next_offset: int | None


@dataclass(frozen=True, slots=True)
class BucketView:
    bucket: str
    count: int
    amount: str


@dataclass(frozen=True, slots=True)
class PortfolioFigures:
    """Money figures for the loans in one currency.

    `disbursed_total` is what was sent to borrowers (amount received) on loans that were paid
    out; `repaid_total` is every successful repayment; `outstanding_balance` is what active loans
    still owe; `overdue_amount` is what active loans should have paid by today and did not.
    """

    currency: str
    disbursed_total: str
    outstanding_balance: str
    repaid_total: str
    overdue_amount: str
    overdue_count: int
    buckets: tuple[BucketView, ...]


@dataclass(frozen=True, slots=True)
class PortfolioView:
    as_of: str
    loan_count: int
    loans_by_status: dict[str, int]
    currencies: tuple[PortfolioFigures, ...]

    @classmethod
    def of(cls, loans: list[Loan], today: date) -> PortfolioView:
        by_status = {status.value: 0 for status in LoanStatus}
        for loan in loans:
            by_status[loan.status.value] += 1
        figures = []
        for currency in sorted({loan.currency for loan in loans}):
            mine = [loan for loan in loans if loan.currency == currency]
            figures.append(_figures(currency, mine, today))
        return cls(
            as_of=today.isoformat(),
            loan_count=len(loans),
            loans_by_status=by_status,
            currencies=tuple(figures),
        )


def _figures(currency: str, loans: list[Loan], today: date) -> PortfolioFigures:
    zero = Decimal(0)
    disbursed = sum(
        (
            loan.terms.amount_received.amount
            for loan in loans
            if loan.status in (LoanStatus.ACTIVE, LoanStatus.REPAID)
        ),
        start=zero,
    )
    repaid = sum((loan.paid.amount for loan in loans), start=zero)
    active = [loan for loan in loans if loan.status is LoanStatus.ACTIVE]
    outstanding = sum((loan.balance.amount for loan in active), start=zero)
    counts = {label: 0 for label, _, _ in BUCKETS}
    amounts = {label: zero for label, _, _ in BUCKETS}
    overdue_amount, overdue_count = zero, 0
    for loan in active:
        days = loan.days_overdue(today)
        label = bucket_of(days)
        if label is None:
            continue
        owed = loan.amount_due_by(today).amount
        counts[label] += 1
        amounts[label] += owed
        overdue_amount += owed
        overdue_count += 1
    return PortfolioFigures(
        currency=currency,
        disbursed_total=_amount(disbursed),
        outstanding_balance=_amount(outstanding),
        repaid_total=_amount(repaid),
        overdue_amount=_amount(overdue_amount),
        overdue_count=overdue_count,
        buckets=tuple(
            BucketView(label, counts[label], _amount(amounts[label])) for label, _, _ in BUCKETS
        ),
    )
