"""Loan quote: the repayment schedule and cost of credit for an amount and term. See Task B2.

Every figure a borrower sees is computed here, on the server, with `Decimal` only. The working
rules below are owner decisions recorded in the design spec (§13); the rate and fees themselves
come from the approved product version, never from code.

    r = monthly_rate / 100
    reducing: payment = ceil(P*r / (1 - (1+r)^-n));  interest_k = round_half_up(balance*r)
    flat:     payment = ceil((P + P*r*n) / n);          interest_k = round_half_up(P*r)
    k < n: amount = payment, principal = payment - interest_k
    k = n: principal = remaining balance, amount = principal + interest_k
    due_date_k = as_of + k calendar months, clamped to the month end
    fees: fixed = value; percentage = round_half_up(P*value/100); amount_received = P - fees
    total_cost_of_credit = total_interest + fees

The last instalment absorbs the rounding difference, so it never exceeds the regular payment:
when rounding interest half up would push it above, the regular payment is raised by one minor
unit (a refinement of the plan's formula; see the B2 tests for the counterexamples).

Day products (ADR 0007) are repaid in a single payment `d` days after `as_of`, with flat simple
interest on a 30-day month, rounded half up exactly like a flat instalment's interest:

    interest = round_half_up(P * r * d / 30);  amount = P + interest;  due_date = as_of + d days

Rounding is to the currency's minor unit (whole shillings for UGX).
"""

from __future__ import annotations

import calendar
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import ROUND_CEILING, ROUND_DOWN, ROUND_HALF_UP, Decimal, localcontext

from lending.origination.domain.product_terms import (
    InvalidApplication,
    ProductTerms,
    QuoteFee,
    ensure_within_terms,
)
from lending.shared.domain.model import require_utc
from lending.shared.domain.money import MINOR_UNITS, Money

_RATE_STEP = Decimal("0.0001")
_HUNDRED = Decimal(100)
# Day products price interest on a 30-day month (ADR 0007).
DAYS_PER_MONTH = Decimal(30)


@dataclass(frozen=True, slots=True)
class Instalment:
    number: int
    due_date: date
    principal: Money
    interest: Money
    amount: Money


@dataclass(frozen=True, slots=True)
class FeeCharge:
    name: str
    amount: Money


@dataclass(frozen=True, slots=True)
class Quote:
    product_id: str
    product_version: int
    currency: str
    principal: Money
    term: int
    term_unit: str  # "day" or "month"
    amount_received: Money
    fees: tuple[FeeCharge, ...]
    total_interest: Money
    total_repayable: Money
    total_cost_of_credit: Money
    monthly_interest_rate: Decimal
    annual_interest_rate: Decimal
    interest_basis: str
    first_due_date: date
    instalments: tuple[Instalment, ...]
    quoted_at: datetime

    def __post_init__(self) -> None:
        if not self.instalments:
            raise InvalidApplication("a quote needs at least one instalment")
        object.__setattr__(self, "quoted_at", require_utc(self.quoted_at, "quoted_at"))

    @property
    def last_due_date(self) -> date:
        return self.instalments[-1].due_date


def add_months(start: date, months: int) -> date:
    """Same day `months` calendar months later, clamped to the last day of a shorter month."""
    index = start.month - 1 + months
    year, month = start.year + index // 12, index % 12 + 1
    return date(year, month, min(start.day, calendar.monthrange(year, month)[1]))


def compute_quote(
    terms: ProductTerms,
    amount: Money,
    term: int,
    as_of: date,
    *,
    term_unit: str = "month",
    quoted_at: datetime | None = None,
    require_open: bool = True,
) -> Quote:
    """Price `amount` over `term` (in `term_unit`, which must match the product's unit)."""
    ensure_within_terms(terms, amount, term, term_unit, require_open=require_open)
    currency = amount.currency
    step = Decimal(1).scaleb(-MINOR_UNITS[currency])
    principal = amount.amount
    n = term
    rate = terms.monthly_interest_rate / _HUNDRED

    def ceil(value: Decimal) -> Decimal:
        return value.quantize(step, rounding=ROUND_CEILING)

    with localcontext() as ctx:
        ctx.prec = 50
        if terms.repayment_style == "single":
            rows = [_single_payment(principal, rate, n, as_of, currency)]
        elif terms.repayment_style == "weekly_instalments":
            rows = _weekly_payments(principal, rate, n, as_of, currency)
        else:
            rows = _instalments(terms, principal, n, rate, as_of, currency, ceil, step)
        charges = tuple(_charge(fee, principal, currency) for fee in terms.fees)
    fees_total = sum((c.amount.amount for c in charges), Decimal(0))
    if fees_total >= principal:
        raise InvalidApplication("fees cannot consume the whole principal")
    total_interest = sum((r.interest.amount for r in rows), Decimal(0))
    total_repayable = sum((r.amount.amount for r in rows), Decimal(0))
    monthly = terms.monthly_interest_rate.quantize(_RATE_STEP)
    return Quote(
        product_id=terms.product_id,
        product_version=terms.version,
        currency=currency,
        principal=amount,
        term=term,
        term_unit=terms.term_unit,
        amount_received=Money(principal - fees_total, currency),
        fees=charges,
        total_interest=Money(total_interest, currency),
        total_repayable=Money(total_repayable, currency),
        total_cost_of_credit=Money(total_interest + fees_total, currency),
        monthly_interest_rate=monthly,
        annual_interest_rate=(monthly * 12).quantize(_RATE_STEP),
        interest_basis=terms.interest_basis,
        first_due_date=rows[0].due_date,
        instalments=tuple(rows),
        quoted_at=quoted_at if quoted_at is not None else datetime.combine(as_of, time(), UTC),
    )


def _single_payment(
    principal: Decimal, rate: Decimal, days: int, as_of: date, currency: str
) -> Instalment:
    """Day product: principal plus flat interest for `days` on a 30-day month, due at the end."""
    step = Decimal(1).scaleb(-MINOR_UNITS[currency])
    interest = (principal * rate * days / DAYS_PER_MONTH).quantize(step, rounding=ROUND_HALF_UP)
    return Instalment(
        number=1,
        due_date=as_of + timedelta(days=days),
        principal=Money(principal, currency),
        interest=Money(interest, currency),
        amount=Money(principal + interest, currency),
    )


def _weekly_payments(
    principal: Decimal, rate: Decimal, days: int, as_of: date, currency: str
) -> list[Instalment]:
    """Day product repaid weekly (ADR 0027): flat interest for `days` on a 30-day month, as for
    one payment, split evenly over a payment every 7 days and a last one on the final day."""
    step = Decimal(1).scaleb(-MINOR_UNITS[currency])
    interest = (principal * rate * days / DAYS_PER_MONTH).quantize(step, rounding=ROUND_HALF_UP)
    due_days = [*range(7, days, 7), days]
    count = len(due_days)
    part_principal = (principal / count).quantize(step, rounding=ROUND_DOWN)
    part_interest = (interest / count).quantize(step, rounding=ROUND_DOWN)
    rows: list[Instalment] = []
    for k, day in enumerate(due_days, start=1):
        last = k == count
        p = principal - part_principal * (count - 1) if last else part_principal
        i = interest - part_interest * (count - 1) if last else part_interest
        rows.append(
            Instalment(
                number=k,
                due_date=as_of + timedelta(days=day),
                principal=Money(p, currency),
                interest=Money(i, currency),
                amount=Money(p + i, currency),
            )
        )
    return rows


def _instalments(
    terms: ProductTerms,
    principal: Decimal,
    n: int,
    rate: Decimal,
    as_of: date,
    currency: str,
    ceil: Callable[[Decimal], Decimal],
    step: Decimal,
) -> list[Instalment]:
    """Month product: `n` monthly instalments (rules in the module docstring)."""
    if terms.interest_basis == "flat":
        payment = ceil((principal + principal * rate * n) / n)
    elif rate == 0:
        payment = ceil(principal / n)
    else:
        payment = ceil(principal * rate / (1 - (1 + rate) ** -n))

    rows = _schedule(terms, principal, n, rate, payment, as_of, currency)
    # Rounding interest half up can leave the last instalment a minor unit above the
    # others. The last instalment must absorb the difference (spec §13), so raise the
    # regular payment by one minor unit until it does; one step always suffices in
    # practice, the bound only guards against a non-terminating loop.
    for _ in range(n + 1):
        if rows[-1].amount.amount <= payment:
            break
        payment += step
        rows = _schedule(terms, principal, n, rate, payment, as_of, currency)
    else:
        raise InvalidApplication("the schedule would not amortise this loan")
    return rows


def _schedule(
    terms: ProductTerms,
    principal: Decimal,
    n: int,
    rate: Decimal,
    payment: Decimal,
    as_of: date,
    currency: str,
) -> list[Instalment]:
    step = Decimal(1).scaleb(-MINOR_UNITS[currency])
    balance = principal
    rows: list[Instalment] = []
    for k in range(1, n + 1):
        base = principal if terms.interest_basis == "flat" else balance
        interest = (base * rate).quantize(step, rounding=ROUND_HALF_UP)
        if k < n:
            paid_principal, due = payment - interest, payment
        else:
            paid_principal = balance
            due = paid_principal + interest
        if paid_principal < 0 or (k < n and paid_principal > balance):
            raise InvalidApplication("the schedule would not amortise this loan")
        balance -= paid_principal
        rows.append(
            Instalment(
                number=k,
                due_date=add_months(as_of, k),
                principal=Money(paid_principal, currency),
                interest=Money(interest, currency),
                amount=Money(due, currency),
            )
        )
    return rows


def _charge(fee: QuoteFee, principal: Decimal, currency: str) -> FeeCharge:
    if fee.kind == "fixed":
        # Money rejects a fixed fee more precise than the currency allows.
        return FeeCharge(name=fee.name, amount=Money(fee.value, currency))
    step = Decimal(1).scaleb(-MINOR_UNITS[currency])
    value = (principal * fee.value / _HUNDRED).quantize(step, rounding=ROUND_HALF_UP)
    return FeeCharge(name=fee.name, amount=Money(value, currency))
