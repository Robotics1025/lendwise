"""Value objects describing the terms of one loan product version. See work item PROD-001.

These types only check that terms are well formed. Whether a rate or fee is acceptable lending
policy is a human decision recorded by the maker-checker approval on publication.
"""

from __future__ import annotations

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


class RepaymentFrequency(StrEnum):
    MONTHLY = "monthly"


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
    min_term_months: int
    max_term_months: int
    # Percentage per month exactly as entered by the product manager, e.g. 2.5 means 2.5%/month.
    monthly_interest_rate: Decimal
    interest_basis: InterestBasis
    fees: tuple[Fee, ...] = ()
    repayment_frequency: RepaymentFrequency = RepaymentFrequency.MONTHLY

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
        if not all(
            isinstance(t, int) and not isinstance(t, bool)
            for t in (self.min_term_months, self.max_term_months)
        ):
            raise InvalidProduct("term bounds must be whole months")
        if not 1 <= self.min_term_months <= self.max_term_months:
            raise InvalidProduct("term bounds must be positive and ordered")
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
        try:
            frequency = RepaymentFrequency(self.repayment_frequency)
        except ValueError:
            raise InvalidProduct(
                f"unsupported repayment frequency {self.repayment_frequency!r}"
            ) from None
        object.__setattr__(self, "repayment_frequency", frequency)

    @property
    def annual_interest_rate(self) -> Decimal:
        """Nominal annual rate: twelve times the monthly rate (not compounded)."""
        return (self.monthly_interest_rate * 12).quantize(_PERCENT_STEP)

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
