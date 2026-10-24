"""Origination errors with exact API codes (docs/api/mvp-contract.md, ADR 0006)."""

from lending.shared.application.errors import CodedError


class IdentityNotSubmitted(CodedError):
    """The borrower has not submitted their identity for verification yet."""

    status_code = 403
    error_code = "identity_not_submitted"


class IdentityNotVerified(CodedError):
    """An application cannot be approved until the borrower's identity is verified."""

    status_code = 409
    error_code = "identity_not_verified"
