"""Origination's snapshot of one published loan product version.

The loan products context owns products; origination receives this snapshot through the
`ProductCatalog` port (wired in `lending.main`) and never imports that context's model.
"""

from __future__ import annotations

import itertools
from dataclasses import dataclass
from decimal import Decimal

from lending.shared.domain.model import DomainError
from lending.shared.domain.money import Money

INTEREST_BASES = ("reducing", "flat")
FEE_KINDS = ("fixed", "percentage")
TERM_UNITS = ("day", "month")
# Day products are repaid in one payment; month products in monthly instalments (ADR 0007).
STYLE_FOR_UNIT = {"day": "single", "month": "monthly_instalments"}
STYLES_FOR_UNIT = {
    "day": frozenset({"single", "weekly_instalments"}),
    "month": frozenset({"monthly_instalments"}),
}


class InvalidApplication(DomainError):
    pass


class TermNotAllowed(InvalidApplication):
    """The requested term (or its unit) is not one the product version offers."""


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
    term_unit: str  # "day" or "month"
    allowed_terms: tuple[int, ...]  # strictly ascending, in term_unit
    open_for_applications: bool
    # Percentage per month, e.g. Decimal("2.5000") means 2.5% a month.
    monthly_interest_rate: Decimal
    interest_basis: str  # "reducing" or "flat"
    fees: tuple[QuoteFee, ...] = ()
    repayment_style: str = ""  # "single" or "monthly_instalments"; defaults from term_unit

    def __post_init__(self) -> None:
        if not self.product_id or self.version < 1:
            raise DomainError("product id and a positive version are required")
        if self.min_amount.currency != self.max_amount.currency:
            raise DomainError("product amount bounds must share one currency")
        if not self.min_amount.is_positive() or self.min_amount > self.max_amount:
            raise DomainError("product amount bounds must be positive and ordered")
        if self.term_unit not in TERM_UNITS:
            raise DomainError(f"term unit must be one of {list(TERM_UNITS)}")
        terms = tuple(self.allowed_terms)
        if not terms or terms[0] < 1 or any(a >= b for a, b in itertools.pairwise(terms)):
            raise DomainError("allowed terms must be positive and strictly ascending")
        object.__setattr__(self, "allowed_terms", terms)
        style = self.repayment_style or STYLE_FOR_UNIT[self.term_unit]
        if style not in STYLES_FOR_UNIT[self.term_unit]:
            raise DomainError(f"{self.term_unit} products cannot be repaid as {style}")
        object.__setattr__(self, "repayment_style", style)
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
    terms: ProductTerms, amount: Money, term: int, term_unit: str, *, require_open: bool = True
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
    if term_unit != terms.term_unit or term not in terms.allowed_terms:
        offered = ", ".join(str(t) for t in terms.allowed_terms)
        raise TermNotAllowed(
            f"term must be one of {offered} {terms.term_unit}s, got {term} {term_unit}s"
        )
