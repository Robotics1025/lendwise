"""A binding offer issued on approval, and the borrower's explicit acceptance (spec §11a.2)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from lending.origination.domain.quote import Quote
from lending.shared.domain.model import DomainError, require_utc
from lending.shared.domain.money import Money

# Fixed English abbreviations: the confirmation text must not depend on the server locale.
_MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


@dataclass(frozen=True, slots=True)
class Offer:
    quote: Quote
    issued_at: datetime
    expires_at: datetime

    def __post_init__(self) -> None:
        object.__setattr__(self, "issued_at", require_utc(self.issued_at, "issued_at"))
        object.__setattr__(self, "expires_at", require_utc(self.expires_at, "expires_at"))
        if self.expires_at <= self.issued_at:
            raise DomainError("an offer must expire after it is issued")

    @property
    def confirmation_text_required(self) -> str:
        """The exact sentence the borrower must confirm; built here, never by a client."""
        last = self.quote.last_due_date
        total = self.quote.total_repayable
        return (
            f"I understand I will repay {total.currency} {total.amount:,} "
            f"by {last.day:02d} {_MONTHS[last.month - 1]} {last.year}"
        )

    def is_expired(self, at: datetime) -> bool:
        return at >= self.expires_at


@dataclass(frozen=True, slots=True)
class Acceptance:
    """Evidence of acceptance: what the borrower confirmed, and when."""

    accepted_at: datetime
    total_repayable: Money
    confirmation_text: str

    def __post_init__(self) -> None:
        object.__setattr__(self, "accepted_at", require_utc(self.accepted_at, "accepted_at"))
