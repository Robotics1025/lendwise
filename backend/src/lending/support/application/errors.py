"""Errors with their own API codes (docs/api/mvp-contract.md "Support tickets")."""

from __future__ import annotations

from lending.shared.application.errors import CodedError


class TooManyOpenTickets(CodedError):
    """The borrower already has the most open (not closed) tickets allowed."""

    status_code = 409
    error_code = "support_ticket_limit"

    def __init__(self, limit: int) -> None:
        super().__init__(f"you can have at most {limit} open help requests; close one first")
        self.limit = limit

    def extra(self) -> dict[str, object]:
        return {"limit": self.limit}


class TicketClosed(CodedError):
    """Nobody writes in a closed ticket."""

    status_code = 409
    error_code = "support_ticket_closed"
