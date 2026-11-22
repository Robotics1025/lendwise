"""Value objects describing the terms of one loan product version. See work item PROD-001.

These types only check that terms are well formed. Whether a rate or fee is acceptable lending
policy is a human decision recorded by the maker-checker approval on publication.
"""

from __future__ import annotations

import itertools
from collections.abc import Iterable
from dataclasses import dataclass
from decimal import Decimal
from enum import StrEnum

from lending.shared.domain.model import DomainError
from lending.shared.domain.money import MINOR_UNITS, Money

PERCENT_PLACES = 4
_PERCENT_STEP = Decimal(1).scaleb(-PERCENT_PLACES)
_ZERO = Decimal(0)
_HUNDRED = Decimal(100)


class InvalidProduct(DomainError):
    pass


class FeeKind(StrEnum):
    FIXED = "fixed"
    PERCENTAGE = "percentage"


class TermUnit(StrEnum):
    """What a product's terms count: days (short-term loans) or calendar months."""

    DAY = "day"
    MONTH = "month"


class RepaymentStyle(StrEnum):
    """One payment at the end, weekly payments (ADR 0027) or monthly instalments (ADR 0007)."""

    SINGLE = "single"
    WEEKLY_INSTALMENTS = "weekly_instalments"
    MONTHLY_INSTALMENTS = "monthly_instalments"


# Highest percentage fee, alone or all percentage fees together, as a percentage of the
# principal. A sanity limit against typing errors (30 instead of 3.0), NOT approved fee policy:
# the approved fee schedule and whether fees count toward the interest cap are open compliance
# questions (ADR 0025). Changing this needs owner and compliance sign-off.
MAX_PERCENTAGE_FEE = Decimal(30)

# Owner decision 2026-11-23 (ADR 0027, supersedes ADR 0026): nobody borrows for longer than a
# month. Shortest and longest allowed term per unit value. Checked on draft, revision and
# publication, not when loading stored versions.
TERM_BOUNDS: dict[str, tuple[int, int]] = {"day": (7, 30), "week": (1, 4), "month": (1, 1)}
MIN_TERM_BY_UNIT: dict[str, int] = {unit: low for unit, (low, _) in TERM_BOUNDS.items()}
MAX_TERM_BY_UNIT: dict[str, int] = {unit: high for unit, (_, high) in TERM_BOUNDS.items()}

# Upper bound on a term, per unit; a sanity limit, not lending policy.
MAX_TERM = {TermUnit.DAY: 366, TermUnit.MONTH: 600}
# Day products are repaid in one payment or weekly (ADR 0027); month products in monthly
# instalments (ADR 0007). STYLE_FOR_UNIT is the default when none is given.
STYLE_FOR_UNIT = {
    TermUnit.DAY: RepaymentStyle.SINGLE,
    TermUnit.MONTH: RepaymentStyle.MONTHLY_INSTALMENTS,
}
STYLES_FOR_UNIT = {
    TermUnit.DAY: frozenset({RepaymentStyle.SINGLE, RepaymentStyle.WEEKLY_INSTALMENTS}),
    TermUnit.MONTH: frozenset({RepaymentStyle.MONTHLY_INSTALMENTS}),
}


class InterestBasis(StrEnum):
    """How interest accrues: on the outstanding balance, or on the original principal."""

    REDUCING = "reducing"
    FLAT = "flat"


def percentage(value: object, what: str) -> Decimal:
    """Validate a percentage: a finite Decimal in [0, 100] with at most four decimal places.

    Returns it at exactly four decimal places so equal rates always render identically.
    """
    if not isinstance(value, Decimal) or not value.is_finite():
        raise InvalidProduct(f"{what} must be a finite Decimal percentage, got {value!r}")
    if not _ZERO <= value <= _HUNDRED:
        raise InvalidProduct(f"{what} must be between 0 and 100, got {value}")
    canonical = value.quantize(_PERCENT_STEP)
    if value != canonical:
        raise InvalidProduct(f"{what} allows at most {PERCENT_PLACES} decimal places, got {value}")
    return canonical.copy_abs() if canonical == _ZERO else canonical


@dataclass(frozen=True, slots=True)
class Fee:
    """A fee charged on a loan: a fixed amount, or a percentage of the principal."""

    name: str
    kind: FeeKind
    value: Money | Decimal

    def __post_init__(self) -> None:
        name = self.name.strip() if isinstance(self.name, str) else ""
        if not name:
            raise InvalidProduct("fee name is required")
        object.__setattr__(self, "name", name)
        try:
            kind = FeeKind(self.kind)
        except ValueError:
            raise InvalidProduct(f"unknown fee kind {self.kind!r}") from None
        object.__setattr__(self, "kind", kind)

        if kind is FeeKind.FIXED:
            if not isinstance(self.value, Money):
                raise InvalidProduct(f"fixed fee {name!r} must be a Money amount")
            if self.value.amount < 0:
                raise InvalidProduct(f"fixed fee {name!r} cannot be negative")
        else:
            object.__setattr__(self, "value", percentage(self.value, f"percentage fee {name!r}"))


@dataclass(frozen=True, slots=True)
class VersionTerms:
    """Everything a borrower is offered under one product version."""

    currency: str
    min_amount: Money
    max_amount: Money
    term_unit: TermUnit
    # The terms a borrower may choose, in `term_unit`, strictly ascending.
    allowed_terms: tuple[int, ...]
    repayment_style: RepaymentStyle
    # Percentage per month exactly as entered by the product manager, e.g. 2.5 means 2.5%/month.
    monthly_interest_rate: Decimal
    interest_basis: InterestBasis
    fees: tuple[Fee, ...] = ()

    def __post_init__(self) -> None:
        if self.currency not in MINOR_UNITS:
            raise InvalidProduct(f"unsupported currency {self.currency!r}")
        if not (
            isinstance(self.min_amount, Money)
            and isinstance(self.max_amount, Money)
            and self.min_amount.currency == self.currency
            and self.max_amount.currency == self.currency
        ):
            raise InvalidProduct(
                f"amount bounds must be Money in the product currency {self.currency}"
            )
        if not self.min_amount.is_positive() or self.min_amount > self.max_amount:
            raise InvalidProduct("amount bounds must be positive and ordered")
        self._check_terms()
        object.__setattr__(
            self,
            "monthly_interest_rate",
            percentage(self.monthly_interest_rate, "monthly interest rate"),
        )
        try:
            basis = InterestBasis(self.interest_basis)
        except ValueError:
            raise InvalidProduct(
                f"interest basis must be one of {[b.value for b in InterestBasis]}, "
                f"got {self.interest_basis!r}"
            ) from None
        object.__setattr__(self, "interest_basis", basis)
        object.__setattr__(self, "fees", self._checked_fees(self.fees))
        if self.term_unit is TermUnit.DAY and basis is not InterestBasis.FLAT:
            raise InvalidProduct("day products charge flat interest; set interest basis to flat")

    @property
    def annual_interest_rate(self) -> Decimal:
        """Nominal annual rate: twelve times the monthly rate (not compounded)."""
        return (self.monthly_interest_rate * 12).quantize(_PERCENT_STEP)

    @property
    def min_term(self) -> int:
        return self.allowed_terms[0]

    @property
    def max_term(self) -> int:
        return self.allowed_terms[-1]

    def allows(self, term: int, unit: str) -> bool:
        return unit == self.term_unit.value and term in self.allowed_terms

    def _check_terms(self) -> None:
        try:
            unit = TermUnit(self.term_unit)
        except ValueError:
            raise InvalidProduct(
                f"term unit must be one of {[u.value for u in TermUnit]}, got {self.term_unit!r}"
            ) from None
        object.__setattr__(self, "term_unit", unit)
        try:
            style = RepaymentStyle(self.repayment_style)
        except ValueError:
            raise InvalidProduct(
                f"repayment style must be one of {[r.value for r in RepaymentStyle]}, "
                f"got {self.repayment_style!r}"
            ) from None
        if style not in STYLES_FOR_UNIT[unit]:
            allowed = sorted(s.value for s in STYLES_FOR_UNIT[unit])
            raise InvalidProduct(
                f"{unit.value} products are repaid as one of {allowed}, not {style.value}"
            )
        object.__setattr__(self, "repayment_style", style)
        terms = tuple(self.allowed_terms) if isinstance(self.allowed_terms, list | tuple) else ()
        if not terms:
            raise InvalidProduct("at least one allowed term is required")
        if not all(isinstance(t, int) and not isinstance(t, bool) for t in terms):
            raise InvalidProduct(f"allowed terms must be whole {unit.value}s")
        if not terms[0] >= 1 or terms[-1] > MAX_TERM[unit]:
            raise InvalidProduct(f"allowed terms must be between 1 and {MAX_TERM[unit]}")
        if any(a >= b for a, b in itertools.pairwise(terms)):
            raise InvalidProduct("allowed terms must be strictly ascending")
        object.__setattr__(self, "allowed_terms", terms)

    def _checked_fees(self, fees: Iterable[Fee]) -> tuple[Fee, ...]:
        checked = tuple(fees)
        seen: set[str] = set()
        for fee in checked:
            if not isinstance(fee, Fee):
                raise InvalidProduct("fees must be Fee values")
            if isinstance(fee.value, Money) and fee.value.currency != self.currency:
                raise InvalidProduct(
                    f"fixed fee {fee.name!r} must be in the product currency {self.currency}"
                )
            key = fee.name.casefold()
            if key in seen:
                raise InvalidProduct(f"duplicate fee name {fee.name!r}")
            seen.add(key)
        return checked


def term_problem(terms: VersionTerms) -> str | None:
    """Why a term is outside the allowed range, or None (ADR 0027: 7-30 days, at most a month).

    Allowed terms are ascending, so checking the shortest and the longest is enough.
    """
    unit = terms.term_unit.value
    low, high = TERM_BOUNDS[unit]
    if terms.min_term < low:
        return f"the shortest term of {terms.min_term} {unit}(s) is too short: at least {low}"
    if terms.max_term > high:
        return (
            f"the longest term of {terms.max_term} {unit}(s) is too long: nobody borrows for "
            f"longer than a month, so {unit} terms are at most {high}"
        )
    return None


def fee_problem(terms: VersionTerms) -> str | None:
    """Why the fees would leave a borrower with too little, or None when they are acceptable.

    Checked when a version is drafted, revised and published (not on loading stored versions,
    so a version saved before these rules still loads). Fees are taken from the amount paid
    out, so on the smallest loan they must leave something to pay out.
    """
    percentages = [f.value for f in terms.fees if isinstance(f.value, Decimal)]
    for fee in terms.fees:
        if isinstance(fee.value, Decimal) and fee.value > MAX_PERCENTAGE_FEE:
            return (
                f"the {fee.name} fee of {fee.value:f}% is above the highest allowed "
                f"percentage fee of {MAX_PERCENTAGE_FEE:f}%"
            )
        if isinstance(fee.value, Money) and fee.value >= terms.min_amount:
            return (
                f"the {fee.name} fee of {terms.currency} {fee.value.amount:f} must be less "
                f"than the smallest loan amount of {terms.currency} {terms.min_amount.amount:f}"
            )
    if sum(percentages, _ZERO) > MAX_PERCENTAGE_FEE:
        return (
            f"the percentage fees add up to more than {MAX_PERCENTAGE_FEE:f}% of the amount "
            "borrowed"
        )
    fixed = sum((f.value.amount for f in terms.fees if isinstance(f.value, Money)), _ZERO)
    on_smallest = fixed + terms.min_amount.amount * sum(percentages, _ZERO) / _HUNDRED
    if on_smallest >= terms.min_amount.amount:
        return (
            f"the fees on the smallest loan ({terms.currency} {terms.min_amount.amount:f}) "
            "would take the whole amount; lower the fees or raise the smallest amount"
        )
    return None
