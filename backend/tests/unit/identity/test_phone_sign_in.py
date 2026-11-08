"""Phone sign-in rules on the account (ADR 0009)."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import uuid4

import pytest

from lending.identity.domain.account import (
    Account,
    InvalidAccount,
    normalise_login_phone,
)

NOW = datetime(2026, 11, 8, tzinfo=UTC)


def account() -> Account:
    return Account.register_with_phone(id=uuid4(), phone="+256772123456", at=NOW)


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
