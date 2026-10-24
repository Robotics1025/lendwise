"""Origination's snapshot of one published loan product version.

The loan products context owns products; origination receives this snapshot through the
`ProductCatalog` port (wired in `lending.main`) and never imports that context's model.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from lending.shared.domain.model import DomainError
from lending.shared.domain.money import Money

INTEREST_BASES = ("reducing", "flat")
FEE_KINDS = ("fixed", "percentage")


class InvalidApplication(DomainError):
    pass


def _percentage(value: object, what: str) -> Decimal:
    if not isinstance(value, Decimal) or not value.is_finite() or not 0 <= value <= 100:
        raise InvalidApplication(f"{what} must be a Decimal percentage in [0, 100]")
    return value


@dataclass(frozen=True, slots=True)
class QuoteFee:
    """A product fee: a fixed amount in the product currency, or a percentage of principal."""

    name: str
    kind: str  # "fixed" or "percentage"
    value: Decimal

    def __post_init__(self) -> None:
        if not self.name:
            raise InvalidApplication("fee name is required")
        if self.kind not in FEE_KINDS:
            raise InvalidApplication(f"unknown fee kind {self.kind!r}")
        if self.kind == "percentage":
            _percentage(self.value, f"fee {self.name!r}")
        elif not isinstance(self.value, Decimal) or not self.value.is_finite() or self.value < 0:
            raise InvalidApplication(f"fee {self.name!r} must be a non-negative Decimal")


@dataclass(frozen=True, slots=True)
class ProductTerms:
    """Origination's snapshot of one loan product version. Owned by the loan products context."""

    product_id: str
    version: int
    min_amount: Money
    max_amount: Money
    min_term_months: int
    max_term_months: int
    open_for_applications: bool
    # Percentage per month, e.g. Decimal("2.5000") means 2.5% a month.
    monthly_interest_rate: Decimal
    interest_basis: str  # "reducing" or "flat"
    fees: tuple[QuoteFee, ...] = ()

    def __post_init__(self) -> None:
        if not self.product_id or self.version < 1:
            raise DomainError("product id and a positive version are required")
        if self.min_amount.currency != self.max_amount.currency:
            raise DomainError("product amount bounds must share one currency")
        if not self.min_amount.is_positive() or self.min_amount > self.max_amount:
            raise DomainError("product amount bounds must be positive and ordered")
        if not 1 <= self.min_term_months <= self.max_term_months:
            raise DomainError("product term bounds must be positive and ordered")
        _percentage(self.monthly_interest_rate, "monthly interest rate")
        if self.interest_basis not in INTEREST_BASES:
            raise InvalidApplication(
                f"interest basis must be one of {list(INTEREST_BASES)}, got {self.interest_basis!r}"
            )
        object.__setattr__(self, "fees", tuple(self.fees))

    @property
    def currency(self) -> str:
        return self.min_amount.currency


def ensure_within_terms(
    terms: ProductTerms, amount: Money, term_months: int, *, require_open: bool = True
) -> None:
    """Reject an amount or term the product version does not offer.

    `require_open=False` is for a version the application already pinned at submission: an
    offer is priced on the version the borrower applied under even if a newer one was published.
    """
    if require_open and not terms.open_for_applications:
        raise InvalidApplication(
            f"product {terms.product_id} v{terms.version} is not open for applications"
        )
    if amount.currency != terms.currency:
        raise InvalidApplication(f"currency must be {terms.currency}, got {amount.currency}")
    if not terms.min_amount <= amount <= terms.max_amount:
        raise InvalidApplication(
            f"amount must be between {terms.min_amount} and {terms.max_amount}"
        )
    if not terms.min_term_months <= term_months <= terms.max_term_months:
        raise InvalidApplication(
            f"term must be between {terms.min_term_months} and {terms.max_term_months} months"
        )
