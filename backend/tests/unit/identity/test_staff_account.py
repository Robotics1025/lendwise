"""Staff account rules: roles, invites, sessions (docs/api/mvp-contract.md "Staff accounts")."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from lending.identity.domain.account import (
    INVITE_TTL,
    SESSION_TTL,
    STAFF_ROLES,
    STAFF_SESSION_TTL,
    Account,
    InvalidAccount,
    Session,
    TokenPurpose,
    VerificationToken,
    check_staff_roles,
)

NOW = datetime(2026, 10, 28, 9, 0, tzinfo=UTC)


def staff(roles: frozenset[str] = frozenset({"admin"})) -> Account:
    return Account.invite_staff(
        id=uuid4(), email=" Grace@LendWise.Test ", full_name=" Grace  Achieng ", roles=roles, at=NOW
    )


def test_staff_roles_mirror_every_role_except_borrower() -> None:
    assert frozenset({"admin", "auditor", "operations"}) <= STAFF_ROLES
    assert "borrower" not in STAFF_ROLES
    assert len(STAFF_ROLES) == 7


def test_invited_staff_is_unverified_without_password() -> None:
    member = staff(frozenset({"loan_officer", "auditor"}))
    assert member.email == "grace@lendwise.test"
    assert member.display_name == "Grace Achieng"
    assert member.email_verified is False
    assert member.password_hash is None
    assert member.active is True
    assert member.invited_at == NOW and member.activated_at is None
    assert member.is_staff and not member.is_admin


@pytest.mark.parametrize("roles", [set(), {"borrower"}, {"admin", "borrower"}, {"root"}])
def test_staff_roles_must_be_staff_roles_only(roles: set[str]) -> None:
    with pytest.raises(InvalidAccount):
        check_staff_roles(roles)
    with pytest.raises(InvalidAccount):
        staff(frozenset(roles))


def test_an_account_is_never_borrower_and_staff() -> None:
    with pytest.raises(InvalidAccount, match="never both"):
        Account(
            id=uuid4(),
            email="mixed@example.com",
            email_verified=True,
            roles=frozenset({"borrower", "loan_officer"}),
            created_at=NOW,
        )


def test_borrowers_cannot_be_given_staff_roles() -> None:
    borrower = Account(
        id=uuid4(),
        email="amina@example.com",
        email_verified=True,
        roles=frozenset({"borrower"}),
        created_at=NOW,
    )
    with pytest.raises(InvalidAccount):
        borrower.change_staff_roles(frozenset({"admin"}))
    assert borrower.roles == {"borrower"}
    assert borrower.session_ttl == SESSION_TTL


def test_change_roles_rejects_borrower_and_empty() -> None:
    member = staff()
    for roles in (frozenset(), frozenset({"borrower"})):
        with pytest.raises(InvalidAccount):
            member.change_staff_roles(roles)
    member.change_staff_roles(frozenset({"auditor"}))
    assert member.roles == {"auditor"}


def test_set_password_verifies_email_and_keeps_first_activation() -> None:
    member = staff()
    member.set_password("hash-1", NOW)
    member.set_password("hash-2", NOW + timedelta(days=3))
    assert member.password_hash == "hash-2"
    assert member.email_verified is True
    assert member.activated_at == NOW


def test_deactivate_and_reactivate() -> None:
    member = staff()
    member.deactivate()
    assert member.active is False
    member.reactivate()
    assert member.active is True


def test_staff_sessions_last_twelve_hours() -> None:
    member = staff()
    assert member.session_ttl == STAFF_SESSION_TTL == timedelta(hours=12)
    session = Session.start("h" * 64, member.id, NOW, member.session_ttl)
    assert session.expires_at == NOW + timedelta(hours=12)
    assert session.active(NOW + timedelta(hours=11, minutes=59))
    assert not session.active(NOW + timedelta(hours=12))


def test_invite_token_lasts_72_hours_and_only_for_set_password() -> None:
    token = VerificationToken.issue("h" * 64, uuid4(), NOW, TokenPurpose.SET_PASSWORD)
    assert token.expires_at == NOW + INVITE_TTL == NOW + timedelta(hours=72)
    assert token.usable(NOW + timedelta(hours=71), TokenPurpose.SET_PASSWORD)
    assert not token.usable(NOW + timedelta(hours=72), TokenPurpose.SET_PASSWORD)
    # An invite never verifies an email by itself, and vice versa.
    assert not token.usable(NOW, TokenPurpose.VERIFY_EMAIL)
    verify = VerificationToken.issue("v" * 64, uuid4(), NOW)
    assert verify.purpose is TokenPurpose.VERIFY_EMAIL
    assert not verify.usable(NOW, TokenPurpose.SET_PASSWORD)
