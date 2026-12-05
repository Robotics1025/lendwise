"""What the applicant declared at application time. Self-declared, NOT verified KYC (spec §11a.3).

Every rule names the offending field (`applicant.<field>`) so clients can point at it.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from lending.origination.domain.product_terms import InvalidApplication
from lending.shared.domain.income import IncomeSource as IncomeSource
from lending.shared.domain.income import parse_income_source
from lending.shared.domain.model import DomainError
from lending.shared.domain.money import Money
from lending.shared.domain.national_id import NIN, NIN_RULE
from lending.shared.domain.text import InvalidText, clean_text

UGANDA_MSISDN = re.compile(r"2567[0-9]{8}")
DECIMAL = re.compile(r"\d{1,18}(\.\d{1,4})?")
MIN_AGE, MAX_AGE = 18, 75
PURPOSE_LENGTH = (3, 200)
FIELDS = ("nin", "date_of_birth", "mobile_money_number", "purpose")
# Optional since ADR 0014: the app asks only for the purpose. None means "not asked".
OPTIONAL_MONEY = ("monthly_income", "existing_loans", "weekly_affordable_repayment")


# Highest declared monthly income, other-loan repayments or weekly repayment: a sanity limit
# against typing errors (one billion shillings), not lending policy.
MAX_DECLARED_AMOUNT = Decimal(1_000_000_000)


def _invalid(field: str, rule: str) -> InvalidApplication:
    return InvalidApplication(f"applicant.{field} {rule}", field=f"applicant.{field}")


def _text(field: str, raw: object) -> str:
    if not isinstance(raw, str):
        raise _invalid(field, "must be a string")
    return raw


def _income_source(raw: object) -> IncomeSource:
    try:
        return parse_income_source(_text("income_source", raw))
    except ValueError:
        raise _invalid(
            "income_source", f"must be one of {[s.value for s in IncomeSource]}"
        ) from None


def _money(field: str, raw: object, currency: str) -> Money:
    if not isinstance(raw, str) or not DECIMAL.fullmatch(raw):
        raise _invalid(field, "must be a non-negative decimal string")
    try:
        return Money.of(raw, currency)
    except DomainError:
        raise _invalid(field, f"must be a whole amount in {currency}") from None


def _optional_money(field: str, fields: Mapping[str, object], currency: str) -> Money | None:
    raw = fields.get(field)
    return None if raw is None else _money(field, raw, currency)


@dataclass(frozen=True, slots=True)
class ApplicantProfile:
    nin: str
    date_of_birth: date
    mobile_money_number: str
    income_source: IncomeSource | None
    monthly_income: Money | None
    existing_loans: Money | None
    purpose: str
    weekly_affordable_repayment: Money | None

    def __post_init__(self) -> None:
        if not isinstance(self.nin, str) or not NIN.fullmatch(self.nin):
            raise _invalid("nin", NIN_RULE)
        if not isinstance(self.date_of_birth, date):
            raise _invalid("date_of_birth", "must be a date")
        if not isinstance(self.mobile_money_number, str) or not UGANDA_MSISDN.fullmatch(
            self.mobile_money_number
        ):
            raise _invalid(
                "mobile_money_number", "must be a Uganda mobile number like 2567XXXXXXXX"
            )
        if self.income_source is not None:
            try:
                object.__setattr__(self, "income_source", parse_income_source(self.income_source))
            except ValueError:
                raise _invalid(
                    "income_source", f"must be one of {[s.value for s in IncomeSource]}"
                ) from None
        for field in OPTIONAL_MONEY:
            value = getattr(self, field)
            if value is not None and (not isinstance(value, Money) or value.amount < 0):
                raise _invalid(field, "must be a non-negative amount")
            if value is not None and value.amount > MAX_DECLARED_AMOUNT:
                raise _invalid(
                    field, f"must be at most {MAX_DECLARED_AMOUNT:,} (check for extra zeros)"
                )
        low, high = PURPOSE_LENGTH
        try:
            purpose = clean_text(self.purpose, field="applicant.purpose", low=low, high=high)
        except InvalidText:
            raise _invalid("purpose", f"must be {low} to {high} characters of plain text") from None
        object.__setattr__(self, "purpose", purpose)

    @classmethod
    def parse(cls, fields: Mapping[str, object], *, currency: str) -> ApplicantProfile:
        """Build a profile from primitives (strings), naming the first field that is wrong."""
        for field in FIELDS:
            if field not in fields:
                raise _invalid(field, "is required")
        raw_dob = fields["date_of_birth"]
        try:
            if not isinstance(raw_dob, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", raw_dob):
                raise ValueError
            dob = date.fromisoformat(raw_dob)
        except ValueError:
            raise _invalid("date_of_birth", "must be a valid YYYY-MM-DD date") from None
        return cls(
            nin=_text("nin", fields["nin"]),
            date_of_birth=dob,
            mobile_money_number=_text("mobile_money_number", fields["mobile_money_number"]),
            income_source=(
                None
                if fields.get("income_source") is None
                else _income_source(fields["income_source"])
            ),
            monthly_income=_optional_money("monthly_income", fields, currency),
            existing_loans=_optional_money("existing_loans", fields, currency),
            purpose=_text("purpose", fields["purpose"]),
            weekly_affordable_repayment=_optional_money(
                "weekly_affordable_repayment", fields, currency
            ),
        )

    def age_on(self, day: date) -> int:
        dob = self.date_of_birth
        return day.year - dob.year - ((day.month, day.day) < (dob.month, dob.day))

    def check_age(self, day: date) -> None:
        if not MIN_AGE <= self.age_on(day) <= MAX_AGE:
            raise _invalid("date_of_birth", f"must give an age of {MIN_AGE} to {MAX_AGE}")
