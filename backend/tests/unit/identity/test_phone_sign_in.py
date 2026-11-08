"""Phone sign-in rules on the account (ADR 0009)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from lending.identity.domain.account import (
    Account,
    InvalidAccount,
    check_pin_policy,
    normalise_login_phone,
)

NOW = datetime(2026, 11, 8, tzinfo=UTC)


def account() -> Account:
    return Account.register_with_phone(id=uuid4(), phone="+256772123456", pin_hash="hash", at=NOW)


@pytest.mark.parametrize("raw", ["0772123456", "256772123456", "+256 772 123456", "+256772123456"])
def test_phone_forms_normalise(raw: str) -> None:
    assert normalise_login_phone(raw) == "+256772123456"


@pytest.mark.parametrize("raw", ["", "0412123456", "+254772123456", "077212345"])
def test_non_uganda_mobile_numbers_are_refused(raw: str) -> None:
    with pytest.raises(InvalidAccount):
        normalise_login_phone(raw)


def test_phone_account_is_a_borrower_without_email() -> None:
    created = account()
    assert created.email is None
    assert created.roles == frozenset({"borrower"})
    with pytest.raises(InvalidAccount):
        _ = created.email_address


def test_an_account_needs_email_or_phone() -> None:
    with pytest.raises(InvalidAccount):
        Account(
            id=uuid4(),
            email=None,
            email_verified=False,
            roles=frozenset({"borrower"}),
            created_at=NOW,
        )


def test_staff_cannot_hold_a_login_phone() -> None:
    with pytest.raises(InvalidAccount):
        Account(
            id=uuid4(),
            email="staff@example.com",
            email_verified=True,
            roles=frozenset({"admin"}),
            created_at=NOW,
            login_phone="+256772123456",
        )


@pytest.mark.parametrize("pin", ["", "123", "12345", "abcd", "1111", "1234", "4321", "0123"])
def test_weak_or_malformed_pins_are_refused(pin: str) -> None:
    with pytest.raises(InvalidAccount):
        check_pin_policy(pin)


def test_a_reasonable_pin_is_accepted() -> None:
    check_pin_policy("4071")


def test_fifth_wrong_pin_locks_for_fifteen_minutes() -> None:
    borrower = account()
    for _ in range(4):
        borrower.record_pin_failure(NOW)
    assert not borrower.pin_locked(NOW)
    borrower.record_pin_failure(NOW)
    assert borrower.pin_locked(NOW + timedelta(minutes=14, seconds=59))
    assert not borrower.pin_locked(NOW + timedelta(minutes=15))


def test_new_pin_clears_the_lock() -> None:
    borrower = account()
    for _ in range(5):
        borrower.record_pin_failure(NOW)
    borrower.change_pin("new-hash")
    assert borrower.pin_hash == "new-hash"
    assert not borrower.pin_locked(NOW)
