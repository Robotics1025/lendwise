"""Published integration contract of the credit context.

Origination reads a borrower's limit through an adapter wired in `lending.main`; it never imports
this context. Primitives only: changing a field is a breaking change for every consumer.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class BorrowerLimitFacts:
    borrower_id: str
    currency: str  # ISO 4217
    limit: str  # decimal string
    frozen: bool


@dataclass(frozen=True, slots=True)
class LoanTermsFacts:
    """The price and size of a loan at one level of one policy version (ADR 0032).

    `terms_id` ("level-3") with `policy_version` identifies the pricing an application uses.
    """

    terms_id: str
    policy_version: int
    level: int
    currency: str
    min_amount: str  # decimal strings
    max_amount: str  # the borrower's limit (or the level's limit for `terms_at`)
    monthly_interest_rate: str  # percent, flat
    fee_percent: str  # percent of the amount borrowed, taken from the payout
    late_fee_percent: str  # percent of a missed weekly payment, charged once (ADR 0033)
    weeks: tuple[int, ...]  # allowed loan lengths in weeks, one payment a week
    frozen: bool
