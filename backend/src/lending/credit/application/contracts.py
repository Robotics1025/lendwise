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
