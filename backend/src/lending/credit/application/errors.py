"""Credit errors with exact API codes (docs/api/mvp-contract.md, ADR 0007)."""

from lending.shared.application.errors import CodedError


class NoLimitPolicy(CodedError):
    """No limit policy has been published, so no borrower has a limit yet."""

    status_code = 503
    error_code = "limit_policy_missing"
