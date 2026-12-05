"""Read models for the servicing API (contract types `Loan` and `Repayment`)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from lending.servicing.domain.loan import CARD, MOBILE_MONEY, Loan, PaymentAttempt
from lending.shared.application.serialization import from_primitive, to_primitive


def _iso(value: object) -> str | None:
    return None if value is None else value.isoformat()  # type: ignore[attr-defined]


@dataclass(frozen=True, slots=True)
class InstalmentView:
    number: int
    due_date: str
    amount: str
    status: str  # "paid", "due" or "overdue"


@dataclass(frozen=True, slots=True)
class PaymentView:
    id: str
    kind: str
    amount: str
    status: str
    created_at: str
    updated_at: str
    # The number a repayment was collected from; None for payouts (and in responses stored
    # before this field existed).
    pay_from: str | None = None
    # "mobile_money" or "card" (ADR 0017); older stored responses default to mobile money.
    method: str = "mobile_money"
    # The provider's hosted card page; None for mobile money.
    checkout_url: str | None = None

    @classmethod
    def of(cls, attempt: PaymentAttempt) -> PaymentView:
        return cls(
            id=str(attempt.id),
            kind=attempt.kind,
            amount=str(attempt.amount.amount),
            status=attempt.status.value,
            created_at=attempt.created_at.isoformat(),
            updated_at=attempt.updated_at.isoformat(),
            pay_from=attempt.msisdn
            if attempt.kind == "repayment" and attempt.method == MOBILE_MONEY
            else None,
            method=attempt.method,
            checkout_url=attempt.checkout_url if attempt.method == CARD else None,
        )


@dataclass(frozen=True, slots=True)
class LoanView:
    """Contract type `Loan`. Amounts are decimal strings in `currency`."""

    id: str
    borrower_id: str
    product_id: str
    status: str
    currency: str
    principal: str
    amount_received: str
    fees: str
    total_interest: str
    total_repayable: str
    paid: str
    balance: str
    payout_status: str
    pay_to: str
    next_due_date: str | None
    next_due_amount: str | None
    amount_overdue: str
    days_overdue: int
    accepted_at: str
    activated_at: str | None
    closed_at: str | None
    instalments: tuple[InstalmentView, ...]
    payments: tuple[PaymentView, ...]
    # ADR 0033: late fees charged so far, and the loan's late fee (percent of a missed payment).
    late_fees: str = "0"
    late_fee_percent: str = "0"

    @classmethod
    def of(cls, loan: Loan, today: date) -> LoanView:
        t = loan.terms
        upcoming = loan.next_instalment() if loan.status.value == "active" else None
        # Payments cover late fees first, then the weekly payments in order.
        paid_left = max(loan.paid.amount - loan.late_fees.amount, Decimal(0))
        instalments = []
        for i in t.instalments:
            covered = paid_left >= i.amount.amount
            paid_left = max(paid_left - i.amount.amount, Decimal(0))
            status = "paid" if covered else "overdue" if i.due_date < today else "due"
            instalments.append(
                InstalmentView(i.number, i.due_date.isoformat(), str(i.amount.amount), status)
            )
        due_now = loan.amount_due_by(upcoming.due_date) if upcoming is not None else None
        return cls(
            id=str(loan.id),
            borrower_id=loan.borrower_id,
            product_id=t.product_id,
            status=loan.status.value,
            currency=loan.currency,
            principal=str(t.principal.amount),
            amount_received=str(t.amount_received.amount),
            fees=str(t.fees.amount),
            total_interest=str(t.total_interest.amount),
            total_repayable=str(t.total_repayable.amount),
            paid=str(loan.paid.amount),
            balance=str(loan.balance.amount),
            payout_status=loan.payout.status.value,
            pay_to=loan.payout.msisdn,
            next_due_date=None if upcoming is None else upcoming.due_date.isoformat(),
            next_due_amount=None if due_now is None else str(due_now.amount),
            amount_overdue=str(loan.amount_due_by(today).amount)
            if loan.status.value == "active"
            else "0",
            days_overdue=loan.days_overdue(today),
            accepted_at=t.accepted_at.isoformat(),
            activated_at=_iso(loan.activated_at),
            closed_at=_iso(loan.closed_at),
            instalments=tuple(instalments),
            payments=tuple(
                PaymentView.of(a)
                for a in sorted(
                    (*loan.payouts, *loan.repayments), key=lambda a: a.created_at, reverse=True
                )
            ),
            late_fees=str(loan.late_fees.amount),
            late_fee_percent=f"{t.late_fee_percent.normalize():f}",
        )

    def to_json(self) -> str:
        return json.dumps(to_primitive(self))

    @classmethod
    def from_json(cls, raw: str) -> LoanView:
        return from_primitive(cls, json.loads(raw))
