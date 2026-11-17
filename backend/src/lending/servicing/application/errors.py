"""Servicing errors the API reports with their own status code."""

from __future__ import annotations

from lending.shared.application.errors import CodedError


class CardCheckoutFailed(CodedError):
    """No card checkout page could be made. Nothing was paid."""

    status_code = 502
    error_code = "card_checkout_unavailable"


class RepaymentTooSmall(CodedError):
    """A part-repayment below the minimum; paying the whole balance is always allowed."""

    status_code = 422
    error_code = "repayment_below_minimum"

    def __init__(self, detail: str, *, minimum: str) -> None:
        super().__init__(detail)
        self.minimum = minimum

    def extra(self) -> dict[str, object]:
        return {"minimum": self.minimum}
