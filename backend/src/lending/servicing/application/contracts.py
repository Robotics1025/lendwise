"""Published integration contract of the servicing context.

Notifications reads what borrowers owe through an adapter wired in `lending.main`; it never
imports this context. Primitives only: changing a field is a breaking change for every consumer.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class DueLoanFacts:
    """An active loan's next unpaid instalment on a given day. Amounts are decimal strings."""

    loan_id: str
    borrower_id: str
    currency: str  # ISO 4217
    instalment_number: int
    due_date: str  # ISO date
    amount_due: str  # what is still unpaid of instalments due by `due_date`
    days_overdue: int
