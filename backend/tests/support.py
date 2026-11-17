from __future__ import annotations

import json
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from lending.origination.application.ports import (
    BorrowerIdentity,
    BorrowerLimit,
    ProductCatalog,
    StaffMember,
    UnitOfWork,
)
from lending.origination.application.service import OriginationService
from lending.origination.application.settings import OriginationSettings
from lending.origination.domain.reason_codes import ReasonCodeCatalog
from lending.origination.infrastructure.in_memory import FixedBorrowingLimits
from lending.shared.domain.money import Money

SUBMITTED_AT = datetime(2026, 10, 1, 9, 0, tzinfo=UTC)
# Fake onboarding answers (fixtures, not a real person).
ONBOARDING_CONSENTS = {
    "privacy_notice": True,
    "credit_reference_check": True,
    "accurate_information": True,
    "identity_verification": True,
    "marketing": False,
}
ONBOARDING_PROFILE: dict[str, str | None] = {
    "nationality": "Ugandan",
    "district": "WAKISO",  # from config/uganda_districts.json
    "address": "Kireka, Kira parish",
    "employment_status": "employed",
    "occupation": "Teacher",
    "employer": "Kireka Primary School",
    "income_source": "salary",
    "monthly_income": "1200000",
}
CONFIG_DIR = Path(__file__).resolve().parents[1] / "config"


class FixedClock:
    def __init__(self, now: datetime = SUBMITTED_AT) -> None:
        self.current = now

    def now(self) -> datetime:
        return self.current


def load_config(name: str) -> Any:
    return json.loads((CONFIG_DIR / name).read_text(encoding="utf-8"))


def origination_settings() -> OriginationSettings:
    """The working defaults from backend/config/origination.json."""
    return OriginationSettings.from_dict(load_config("origination.json"))


def reason_code_catalog() -> ReasonCodeCatalog:
    """The draft catalogue from backend/config/reason-codes.json."""
    return ReasonCodeCatalog.from_dict(load_config("reason-codes.json"))


# What the identity context reports for a test borrower (fake data; never a real person).
VERIFIED_IDENTITY = BorrowerIdentity(
    status="verified",
    nin="CM90012345678A",
    date_of_birth="1990-05-17",
    mobile_money_number="256772123456",
)


# Tests that are not about limits run with a limit above every test product's maximum.
GENEROUS_LIMIT = BorrowerLimit(limit=Money.of("100000000", "UGX"), frozen=False)


class StubIdentities:
    """Every borrower has `default` identity unless set otherwise in `by_borrower`."""

    def __init__(self, default: BorrowerIdentity | None = VERIFIED_IDENTITY) -> None:
        self.default = default
        self.by_borrower: dict[str, BorrowerIdentity | None] = {}

    def set_status(self, borrower_id: str, status: str) -> None:
        base = self.by_borrower.get(borrower_id, self.default) or VERIFIED_IDENTITY
        self.by_borrower[borrower_id] = BorrowerIdentity(
            status, base.nin, base.date_of_birth, base.mobile_money_number
        )

    def get(self, borrower_id: str) -> BorrowerIdentity | None:
        return self.by_borrower.get(borrower_id, self.default)


class StubStaff:
    """Any `officer-*` or `manager-*` id is an active reviewer unless set in `members`."""

    def __init__(self) -> None:
        self.members: dict[str, StaffMember | None] = {}

    def get(self, staff_id: str) -> StaffMember | None:
        if staff_id in self.members:
            return self.members[staff_id]
        if staff_id.startswith("officer-"):
            return StaffMember(staff_id, True, frozenset({"loan_officer"}))
        if staff_id.startswith("manager-"):
            return StaffMember(staff_id, True, frozenset({"credit_manager"}))
        return None


def make_origination_service(
    *,
    uow_factory: Callable[[], UnitOfWork],
    catalog: ProductCatalog,
    clock: FixedClock,
    **overrides: Any,
) -> OriginationService:
    kwargs: dict[str, Any] = {
        "settings": origination_settings(),
        "reason_codes": reason_code_catalog(),
        "identities": StubIdentities(),
        "limits": FixedBorrowingLimits(GENEROUS_LIMIT),
        "staff": StubStaff(),
    }
    kwargs.update(overrides)
    return OriginationService(uow_factory=uow_factory, catalog=catalog, clock=clock, **kwargs)
