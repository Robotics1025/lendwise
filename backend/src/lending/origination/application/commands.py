"""Commands accepted by the origination application service.

Fields are primitives so any transport can build them; amounts are decimal strings (never floats).
The service converts them to domain types.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

from lending.shared.application.ports import fingerprint


class _Fingerprinted:
    __slots__ = ()

    def fingerprint(self) -> str:
        fields = asdict(self)  # type: ignore[call-overload]
        del fields["idempotency_key"]
        return fingerprint(fields)


@dataclass(frozen=True, slots=True)
class ApplicantInput:
    """What the borrower types when applying (contract `ApplicantDetails`).

    NIN, date of birth and mobile money number are not typed again: the service copies them from
    the borrower's account (ADR 0006 decision 5).
    """

    purpose: str
    income_source: str | None = None
    monthly_income: str | None = None
    existing_loans: str | None = None
    weekly_affordable_repayment: str | None = None


@dataclass(frozen=True, slots=True)
class SubmitApplication(_Fingerprinted):
    idempotency_key: str
    borrower_id: str
    product_id: str
    product_version: int
    amount: str
    currency: str
    term: int
    term_unit: str  # "day" or "month"
    applicant: ApplicantInput


@dataclass(frozen=True, slots=True)
class AssignApplication(_Fingerprinted):
    idempotency_key: str
    application_id: str
    assignee_id: str


@dataclass(frozen=True, slots=True)
class DecideApplication(_Fingerprinted):
    idempotency_key: str
    application_id: str
    outcome: str
    reason_codes: tuple[str, ...]
    note: str = ""  # internal to staff; never shown to the borrower


@dataclass(frozen=True, slots=True)
class AcceptOffer(_Fingerprinted):
    idempotency_key: str
    application_id: str
    quote_total_repayable: str  # the total the borrower was shown, as a decimal string
    confirmation_text: str


@dataclass(frozen=True, slots=True)
class QuoteLoan:
    """A non-binding price for an amount and term under one product version."""

    product_id: str
    product_version: int
    amount: str
    term: int
    term_unit: str  # "day" or "month"
