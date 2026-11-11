"""Servicing errors the API reports with their own status code."""

from __future__ import annotations

from lending.shared.application.errors import CodedError


class CardCheckoutFailed(CodedError):
    """No card checkout page could be made. Nothing was paid."""

    status_code = 502
    error_code = "card_checkout_unavailable"
