"""Published integration contract of the origination context.

Servicing reads accepted offers through an adapter wired in `lending.main`; it never imports this
context. Primitives only: changing a field is a breaking change for every consumer.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class InstalmentFacts:
    number: int
    due_date: str  # ISO date
    amount: str  # decimal string


@dataclass(frozen=True, slots=True)
class AcceptedOfferFacts:
    """An offer the borrower accepted, exactly as quoted. Amounts are decimal strings."""

    application_id: str
    borrower_id: str
    product_id: str
    currency: str  # ISO 4217
    principal: str
    amount_received: str
    fees: str
    total_interest: str
    total_repayable: str
    accepted_at: str  # ISO UTC timestamp
    instalments: tuple[InstalmentFacts, ...]


@dataclass(frozen=True, slots=True)
class ExpiringOfferFacts:
    """An approved offer the borrower has not accepted yet, and when it expires."""

    application_id: str
    borrower_id: str
    amount: str  # decimal string
    currency: str  # ISO 4217
    expires_at: str  # ISO UTC timestamp
