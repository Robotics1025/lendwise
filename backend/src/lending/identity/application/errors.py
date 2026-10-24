"""Identity errors with the exact API codes from docs/api/mvp-contract.md "Accounts"."""

from lending.shared.application.errors import CodedError


class InvalidCredentials(CodedError):
    """Wrong password or unknown email: the same answer for both (no account enumeration)."""

    status_code = 401
    error_code = "invalid_credentials"


class EmailNotVerified(CodedError):
    status_code = 403
    error_code = "email_not_verified"


class InvalidOrExpiredToken(CodedError):
    status_code = 422
    error_code = "invalid_or_expired_token"


class GoogleNotConfigured(CodedError):
    status_code = 503
    error_code = "google_not_configured"


class InvalidGoogleToken(CodedError):
    status_code = 401
    error_code = "invalid_google_token"


class InvalidSession(CodedError):
    status_code = 401
    error_code = "authentication_required"


class AccountRequired(CodedError):
    """The caller is authenticated, but not with a borrower account (e.g. dev staff headers)."""

    status_code = 403
    error_code = "account_required"
