"""Loan products errors with exact API codes (docs/api/mvp-contract.md, ADR 0007)."""

from decimal import Decimal

from lending.shared.application.errors import CodedError

# The legal ceiling on monthly interest for a licensed money lender (ADR 0007). Overridden by
# INTEREST_CAP_MONTHLY; whether fees count toward it is an open compliance question.
DEFAULT_INTEREST_CAP_MONTHLY = Decimal("2.8")


class RateAboveCap(CodedError):
    """A version cannot be published with a monthly rate above the configured cap."""

    status_code = 422
    error_code = "rate_above_cap"

    def __init__(self, detail: str, *, cap: Decimal) -> None:
        super().__init__(detail)
        self.cap = cap

    def extra(self) -> dict[str, object]:
        return {"cap": f"{self.cap:f}"}


class FeeAboveLimit(CodedError):
    """The fees would take too much of the loan (see `MAX_PERCENTAGE_FEE` in the domain)."""

    status_code = 422
    error_code = "fee_above_limit"


class TermTooShort(CodedError):
    """A term is below the product minimum (ADR 0027, `TERM_BOUNDS`)."""

    status_code = 422
    error_code = "term_too_short"

    def __init__(self, detail: str, *, minimum: int, term_unit: str) -> None:
        super().__init__(detail)
        self.minimum = minimum
        self.term_unit = term_unit

    def extra(self) -> dict[str, object]:
        return {"minimum": self.minimum, "term_unit": self.term_unit}


class TermTooLong(CodedError):
    """A term is longer than a month (ADR 0027, `TERM_BOUNDS`)."""

    status_code = 422
    error_code = "term_too_long"

    def __init__(self, detail: str, *, maximum: int, term_unit: str) -> None:
        super().__init__(detail)
        self.maximum = maximum
        self.term_unit = term_unit

    def extra(self) -> dict[str, object]:
        return {"maximum": self.maximum, "term_unit": self.term_unit}
