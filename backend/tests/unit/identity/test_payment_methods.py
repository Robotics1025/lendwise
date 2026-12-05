"""Numbers a borrower repays from (ADR 0015)."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest

from lending.identity.domain.account import Account, Consent, Onboarding
from lending.identity.domain.payment_methods import (
    MAX_ADDED_NUMBERS,
    DuplicatePaymentMethod,
    InvalidPaymentMethod,
    PaymentMethod,
    TooManyPaymentMethods,
    primary_number,
)
from lending.shared.domain.mobile_money import MobileNetwork, UnsupportedNumber
from lending.shared.domain.model import DomainError, StateConflict

AT = datetime(2026, 11, 12, 9, 0, tzinfo=UTC)
OWNER = UUID("00000000-0000-4000-8000-000000000001")
PRIMARY = "+256772123456"


def add(msisdn: str, existing: list[PaymentMethod], label: str | None = None) -> PaymentMethod:
    return PaymentMethod.add(
        id=uuid4(),
        account_id=OWNER,
        msisdn=msisdn,
        label=label,
        primary=PRIMARY,
        existing=existing,
        at=AT,
    )


def test_a_typed_number_is_stored_international_with_its_network() -> None:
    method = add("0701000123", [], label="  Mum's phone ")
    assert method.msisdn == "+256701000123"
    assert method.network is MobileNetwork.AIRTEL
    assert method.label == "Mum's phone"
    assert method.created_at == AT


def test_a_blank_label_is_no_label() -> None:
    assert add("0782000123", [], label="   ").label is None


def test_a_label_is_at_most_40_characters() -> None:
    assert add("0782000123", [], label="x" * 40).label == "x" * 40
    with pytest.raises(InvalidPaymentMethod):
        add("0782000123", [], label="x" * 41)


def test_only_mtn_and_airtel_numbers_are_added() -> None:
    with pytest.raises(UnsupportedNumber, match="only MTN and Airtel"):
        add("0712000123", [])


def test_the_same_number_twice_or_the_primary_number_conflicts() -> None:
    first = add("0782000123", [])
    with pytest.raises(DuplicatePaymentMethod):
        add("+256782000123", [first])
    with pytest.raises(DuplicatePaymentMethod):
        add("0772123456", [first])
    assert issubclass(DuplicatePaymentMethod, StateConflict)


def test_at_most_five_added_numbers() -> None:
    existing: list[PaymentMethod] = []
    for n in range(MAX_ADDED_NUMBERS):
        existing.append(add(f"078200012{n}", existing))
    with pytest.raises(TooManyPaymentMethods):
        add("0782000129", existing)
    assert issubclass(TooManyPaymentMethods, StateConflict)


def test_a_stored_method_must_be_well_formed() -> None:
    with pytest.raises(DomainError):
        PaymentMethod(uuid4(), OWNER, "0782000123", MobileNetwork.MTN, None, AT)
    with pytest.raises(DomainError):
        PaymentMethod(uuid4(), OWNER, "+256782000123", MobileNetwork.AIRTEL, None, AT)
    with pytest.raises(DomainError):
        PaymentMethod(
            uuid4(), OWNER, "+256782000123", MobileNetwork.MTN, None, AT.replace(tzinfo=None)
        )


def borrower(**changes: object) -> Account:
    fields: dict[str, object] = {
        "id": OWNER,
        "email": "amina@example.com",
        "email_verified": True,
        "roles": frozenset({"borrower"}),
        "created_at": AT,
    }
    fields.update(changes)
    return Account(**fields)  # type: ignore[arg-type]


def test_the_primary_number_is_the_sign_in_phone() -> None:
    assert primary_number(borrower(email=None, login_phone="0772123456")) == PRIMARY


def test_without_a_sign_in_phone_the_onboarding_number_is_primary() -> None:
    consents = tuple(
        Consent(kind, True, AT, "v1") for kind in ("privacy_notice", "credit_reference_check")
    )
    onboarding = Onboarding("Amina N", "256701000123", consents, AT)
    assert primary_number(borrower(onboarding=onboarding)) == "+256701000123"


def test_an_email_account_without_onboarding_has_no_primary_number() -> None:
    assert primary_number(borrower()) is None
