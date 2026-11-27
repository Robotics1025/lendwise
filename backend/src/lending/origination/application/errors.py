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


class TermNotOffered(CodedError):
    """The term or its unit is not in the product version's `allowed_terms` (ADR 0007)."""

    status_code = 422
    error_code = "term_not_allowed"


class AmountAboveLimit(CodedError):
    """The amount is above the borrower's current borrowing limit (ADR 0007)."""

    status_code = 422
    error_code = "amount_above_limit"

    def __init__(self, detail: str, *, limit: str) -> None:
        super().__init__(detail)
        self.limit = limit

    def extra(self) -> dict[str, object]:
        return {"limit": self.limit}


class BorrowingFrozen(CodedError):
    """New applications are frozen until the borrower repays a defaulted loan (ADR 0007)."""

    status_code = 403
    error_code = "borrowing_frozen"


class LimitCurrencyMismatch(CodedError):
    """The borrower's limit is in another currency than the loan; it cannot be compared."""

    status_code = 409
    error_code = "limit_currency_mismatch"


class PricingChanged(CodedError):
    """The borrower applied with the price of a level that is not theirs now (ADR 0032): their
    level moved, or a new pricing version was published. The app reloads the terms."""

    status_code = 409
    error_code = "pricing_changed"


class LimitsUnavailable(CodedError):
    """No limit policy is in force, so no application can be checked against a limit."""

    status_code = 503
    error_code = "limit_policy_missing"


class PhoneNotVerified(CodedError):
    """An email account has not proven the phone its loan would be paid to (ADR 0022)."""

    status_code = 409
    error_code = "phone_not_verified"


class LoanInProgress(CodedError):
    """One loan at a time: an application is in progress or a loan is not repaid (ADR 0018)."""

    status_code = 409
    error_code = "loan_in_progress"


class AssigneeNotFound(CodedError):
    """The assignee is not a staff account."""

    status_code = 422
    error_code = "assignee_not_found"


class AssigneeCannotReview(CodedError):
    """The assignee is staff but is neither a loan officer nor a credit manager."""

    status_code = 422
    error_code = "assignee_cannot_review"


class AssigneeInactive(CodedError):
    """The assignee's staff account is deactivated."""

    status_code = 409
    error_code = "assignee_inactive"
