"""Unit tests for server-generated opaque borrower invite codes."""

from datetime import UTC, datetime
from uuid import uuid4

import pytest

from lending.identity.domain.account import (
    INVITE_CODE,
    Account,
    InvalidAccount,
    generate_invite_code,
    normalise_invite_code,
    normalise_referral_code,
)

NOW = datetime(2026, 12, 29, 12, 0, tzinfo=UTC)


def test_generate_invite_code_format_and_alphabet() -> None:
    codes = {generate_invite_code() for _ in range(200)}
    assert len(codes) == 200
    for code in codes:
        assert INVITE_CODE.fullmatch(code)
        suffix = code.removeprefix("LW-")
        assert set(suffix).isdisjoint(set("0O1ILU"))


def test_normalise_invite_and_referral_codes() -> None:
    assert normalise_invite_code(" lw-7k4m9p ") == "LW-7K4M9P"
    assert normalise_invite_code("lw7k4m9p") == "LW-7K4M9P"
    assert normalise_referral_code("lw7k4m9p") == "LW-7K4M9P"
    assert normalise_referral_code(" LW-7K4M9P ") == "LW-7K4M9P"
    for bad in ("", "LW-012345", "LW-12345", "0772123456"):
        with pytest.raises(InvalidAccount):
            normalise_invite_code(bad)


def test_register_with_phone_issues_opaque_invite_code() -> None:
    account = Account.register_with_phone(id=uuid4(), phone="+256701648706", pin_hash="h", at=NOW)
    assert account.invite_code is not None
    assert INVITE_CODE.fullmatch(account.invite_code)
    assert "701648706" not in account.invite_code


def test_staff_account_cannot_have_invite_code() -> None:
    with pytest.raises(InvalidAccount):
        Account(
            id=uuid4(),
            email="staff@lendwise.test",
            email_verified=True,
            roles=frozenset({"admin"}),
            created_at=NOW,
            invite_code=generate_invite_code(),
        )
