"""Staff accounts through StaffService and IdentityService, in memory and on PostgreSQL.

Contract: docs/api/mvp-contract.md "Staff accounts and admin sign-in".
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime, timedelta
from uuid import UUID

import pytest

from lending.identity.application.errors import (
    AccountDisabled,
    EmailInUse,
    InvalidCredentials,
    InvalidOrExpiredToken,
    SelfLockout,
    StaffGoogleSignIn,
)
from lending.identity.application.ports import GoogleIdentity, UnitOfWork
from lending.identity.application.service import IdentityService
from lending.identity.application.staff_service import CreateStaff, StaffService
from lending.identity.application.views import SessionView
from lending.identity.domain.account import InvalidAccount
from lending.identity.infrastructure.mail import InMemoryEmailSender
from lending.shared.application.errors import (
    IdempotencyConflict,
    InvalidRequest,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.security import Actor, Role
from tests.support import FixedClock

from .conftest import PASSWORD, FakeGoogle, last_invite_token, last_link_token

STAFF_PASSWORD = "staff password 123"


def first_admin(staff: StaffService, mailbox: InMemoryEmailSender) -> tuple[Actor, SessionView]:
    """The CLI path: invite the first admin and accept the invite."""
    invite = staff.invite_from_cli(
        email="root@lendwise.test", full_name="Root Admin", roles=["admin"]
    )
    session = staff.set_password(last_invite_token(mailbox), STAFF_PASSWORD)
    actor = Actor(invite.member.id, frozenset({Role.ADMIN}))
    return actor, session


def invite(
    staff: StaffService,
    admin: Actor,
    email: str = "officer@lendwise.test",
    roles: tuple[str, ...] = ("loan_officer",),
    key: str = "invite-key-0001",
) -> str:
    member = staff.create(
        admin, CreateStaff(idempotency_key=key, email=email, full_name="Olive Officer", roles=roles)
    )
    return member.id


def audit_actions(uow: Callable[[], UnitOfWork], account_id: str) -> list[str]:
    with uow() as work:
        return [e.action for e in work.audit.for_account(UUID(account_id))]


# --- Invites and set-password --------------------------------------------------------------


def test_cli_invite_creates_an_unverified_staff_account_with_a_72_hour_link(
    staff: StaffService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    invite_ = staff.invite_from_cli(
        email=" Root@LendWise.test ", full_name="Root Admin", roles=["admin"]
    )

    assert invite_.link.startswith("http://admin.test/set-password?token=")
    assert invite_.reissued is False
    member = invite_.member
    assert (member.email, member.full_name, member.roles) == (
        "root@lendwise.test",
        "Root Admin",
        ("admin",),
    )
    assert member.active and member.activated_at is None and member.last_sign_in_at is None
    assert member.invited_at == clock.now().isoformat()
    [message] = mailbox.sent
    assert message.to == "root@lendwise.test"
    assert invite_.link in message.body and "72 hours" in message.body


def test_set_password_verifies_email_and_returns_a_12_hour_staff_session(
    staff: StaffService,
    identity: IdentityService,
    mailbox: InMemoryEmailSender,
    clock: FixedClock,
) -> None:
    _, session = first_admin(staff, mailbox)

    assert session.me.roles == ("admin",)
    assert session.me.email_verified is True
    assert datetime.fromisoformat(session.expires_at) == clock.now() + timedelta(hours=12)
    actor = identity.resolve(session.token)
    assert actor is not None and actor.has(Role.ADMIN) and not actor.has(Role.BORROWER)
    # The new password signs in.
    assert identity.login("root@lendwise.test", STAFF_PASSWORD).me.roles == ("admin",)


def test_invite_token_is_single_use(staff: StaffService, mailbox: InMemoryEmailSender) -> None:
    staff.invite_from_cli(email="root@lendwise.test", full_name="Root Admin", roles=["admin"])
    token = last_invite_token(mailbox)
    staff.set_password(token, STAFF_PASSWORD)
    with pytest.raises(InvalidOrExpiredToken):
        staff.set_password(token, "another long password")


def test_invite_token_expires_after_72_hours(
    staff: StaffService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    staff.invite_from_cli(email="root@lendwise.test", full_name="Root Admin", roles=["admin"])
    clock.current += timedelta(hours=72)
    with pytest.raises(InvalidOrExpiredToken):
        staff.set_password(last_invite_token(mailbox), STAFF_PASSWORD)


def test_unknown_invite_token_is_rejected(staff: StaffService) -> None:
    with pytest.raises(InvalidOrExpiredToken):
        staff.set_password("unknown-token-value-123", STAFF_PASSWORD)


def test_set_password_enforces_the_password_policy_and_keeps_the_token(
    staff: StaffService, mailbox: InMemoryEmailSender
) -> None:
    staff.invite_from_cli(email="root@lendwise.test", full_name="Root Admin", roles=["admin"])
    with pytest.raises(InvalidAccount):
        staff.set_password(last_invite_token(mailbox), "short")
    staff.set_password(last_invite_token(mailbox), STAFF_PASSWORD)


def test_invite_and_email_tokens_cannot_stand_in_for_each_other(
    staff: StaffService, identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    staff.invite_from_cli(email="root@lendwise.test", full_name="Root Admin", roles=["admin"])
    # An invite link never verifies an email (which would sign in without a password).
    with pytest.raises(InvalidOrExpiredToken):
        identity.verify_email(last_invite_token(mailbox))
    identity.signup("amina@example.com", PASSWORD)
    with pytest.raises(InvalidOrExpiredToken):
        staff.set_password(last_link_token(mailbox), STAFF_PASSWORD)


def test_unverified_staff_cannot_sign_in_before_setting_a_password(
    staff: StaffService, identity: IdentityService
) -> None:
    staff.invite_from_cli(email="root@lendwise.test", full_name="Root Admin", roles=["admin"])
    with pytest.raises(InvalidCredentials):
        identity.login("root@lendwise.test", STAFF_PASSWORD)


def test_public_signup_never_touches_a_staff_account(
    staff: StaffService, identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    staff.invite_from_cli(email="root@lendwise.test", full_name="Root Admin", roles=["admin"])
    token = last_invite_token(mailbox)
    sent = len(mailbox.sent)

    identity.signup("root@lendwise.test", PASSWORD)
    identity.resend_verification("root@lendwise.test")

    assert len(mailbox.sent) == sent  # no verification link that could hijack the account
    session = staff.set_password(token, STAFF_PASSWORD)  # the invite is still valid
    assert session.me.roles == ("admin",)


def test_cli_refuses_a_borrower_address(
    staff: StaffService, identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    identity.signup("amina@example.com", PASSWORD)
    identity.verify_email(last_link_token(mailbox))
    with pytest.raises(EmailInUse):
        staff.invite_from_cli(email="amina@example.com", full_name="Amina", roles=["admin"])


def test_cli_reissues_a_link_for_existing_staff_and_signs_out_old_sessions(
    staff: StaffService, identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    _, old = first_admin(staff, mailbox)

    again = staff.invite_from_cli(
        email="root@lendwise.test", full_name="Root Admin", roles=["admin"]
    )
    assert again.reissued is True
    staff.set_password(last_invite_token(mailbox), "a brand new password")

    assert identity.resolve(old.token) is None
    with pytest.raises(InvalidCredentials):
        identity.login("root@lendwise.test", STAFF_PASSWORD)
    identity.login("root@lendwise.test", "a brand new password")


# --- Admin API -----------------------------------------------------------------------------


def test_admin_invites_staff_once_per_idempotency_key(
    staff: StaffService, mailbox: InMemoryEmailSender
) -> None:
    admin, _ = first_admin(staff, mailbox)
    sent = len(mailbox.sent)
    command = CreateStaff("invite-key-0001", "officer@lendwise.test", "Olive Officer", ("auditor",))

    first = staff.create(admin, command)
    replay = staff.create(admin, command)

    assert replay == first
    assert first.roles == ("auditor",) and first.activated_at is None
    assert len(mailbox.sent) == sent + 1  # the replay sends no second invite
    with pytest.raises(IdempotencyConflict):
        staff.create(admin, CreateStaff("invite-key-0001", "x@lendwise.test", "X Y", ("auditor",)))


def test_existing_email_is_email_in_use(staff: StaffService, mailbox: InMemoryEmailSender) -> None:
    admin, _ = first_admin(staff, mailbox)
    with pytest.raises(EmailInUse):
        invite(staff, admin, email="ROOT@lendwise.test")


@pytest.mark.parametrize("roles", [(), ("borrower",), ("admin", "borrower"), ("superuser",)])
def test_staff_never_get_the_borrower_role(
    staff: StaffService, mailbox: InMemoryEmailSender, roles: tuple[str, ...]
) -> None:
    admin, _ = first_admin(staff, mailbox)
    with pytest.raises(InvalidAccount):
        invite(staff, admin, roles=roles)


@pytest.mark.parametrize(
    "roles",
    [{Role.BORROWER}, {Role.LOAN_OFFICER}, {Role.AUDITOR}, {Role.CREDIT_MANAGER}],
)
def test_only_admins_invite_and_change_staff(
    staff: StaffService, mailbox: InMemoryEmailSender, roles: set[Role]
) -> None:
    admin, _ = first_admin(staff, mailbox)
    member = invite(staff, admin)
    caller = Actor("caller-1", frozenset(roles))
    with pytest.raises(PermissionDenied):
        invite(staff, caller, email="x@lendwise.test")
    with pytest.raises(PermissionDenied):
        staff.update(caller, member, active=False)


def test_admins_and_auditors_list_staff_in_pages(
    staff: StaffService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    admin, _ = first_admin(staff, mailbox)
    for n in range(3):
        clock.current += timedelta(minutes=1)
        invite(staff, admin, email=f"staff{n}@lendwise.test", key=f"invite-key-{n:04d}")

    auditor = Actor("auditor-1", frozenset({Role.AUDITOR}))
    first = staff.list_staff(auditor, cursor=None, limit=2)
    assert [m.email for m in first.items] == ["root@lendwise.test", "staff0@lendwise.test"]
    assert first.next_cursor is not None
    second = staff.list_staff(admin, cursor=first.next_cursor, limit=2)
    assert [m.email for m in second.items] == ["staff1@lendwise.test", "staff2@lendwise.test"]
    assert second.next_cursor is None
    with pytest.raises(InvalidRequest):
        staff.list_staff(admin, cursor="not-a-cursor", limit=2)
    with pytest.raises(PermissionDenied):
        staff.list_staff(Actor("officer-1", frozenset({Role.LOAN_OFFICER})), cursor=None, limit=2)


def test_list_staff_leaves_out_borrowers(
    staff: StaffService, identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    admin, _ = first_admin(staff, mailbox)
    identity.signup("amina@example.com", PASSWORD)
    identity.verify_email(last_link_token(mailbox))
    page = staff.list_staff(admin, cursor=None, limit=10)
    assert [m.email for m in page.items] == ["root@lendwise.test"]


def test_admin_changes_roles_and_the_change_applies_to_live_sessions(
    staff: StaffService, identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    admin, _ = first_admin(staff, mailbox)
    member = invite(staff, admin)
    session = staff.set_password(last_invite_token(mailbox), STAFF_PASSWORD)

    updated = staff.update(admin, member, roles=["credit_manager", "auditor"])

    assert updated.roles == ("auditor", "credit_manager")
    actor = identity.resolve(session.token)
    assert actor is not None and actor.roles == {Role.AUDITOR, Role.CREDIT_MANAGER}


def test_an_admin_cannot_remove_their_own_admin_role(
    staff: StaffService, mailbox: InMemoryEmailSender
) -> None:
    admin, _ = first_admin(staff, mailbox)
    with pytest.raises(SelfLockout):
        staff.update(admin, admin.id, roles=["auditor"])
    # Adding roles while keeping admin is fine.
    assert staff.update(admin, admin.id, roles=["admin", "auditor"]).roles == ("admin", "auditor")


def test_an_admin_cannot_deactivate_themselves(
    staff: StaffService, mailbox: InMemoryEmailSender
) -> None:
    admin, _ = first_admin(staff, mailbox)
    with pytest.raises(SelfLockout):
        staff.update(admin, admin.id, active=False)


def test_deactivation_revokes_every_session_and_blocks_sign_in(
    staff: StaffService, identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    admin, _ = first_admin(staff, mailbox)
    member = invite(staff, admin)
    first = staff.set_password(last_invite_token(mailbox), STAFF_PASSWORD)
    second = identity.login("officer@lendwise.test", STAFF_PASSWORD)

    assert staff.update(admin, member, active=False).active is False

    assert identity.resolve(first.token) is None
    assert identity.resolve(second.token) is None
    with pytest.raises(AccountDisabled):
        identity.login("officer@lendwise.test", STAFF_PASSWORD)
    # Wrong password on a disabled account still says only "invalid credentials".
    with pytest.raises(InvalidCredentials):
        identity.login("officer@lendwise.test", "wrong password!!")

    staff.update(admin, member, active=True)
    assert identity.login("officer@lendwise.test", STAFF_PASSWORD).me.roles == ("loan_officer",)


def test_deactivation_kills_a_pending_invite(
    staff: StaffService, mailbox: InMemoryEmailSender
) -> None:
    admin, _ = first_admin(staff, mailbox)
    member = invite(staff, admin)
    token = last_invite_token(mailbox)
    staff.update(admin, member, active=False)
    staff.update(admin, member, active=True)
    with pytest.raises(InvalidOrExpiredToken):
        staff.set_password(token, STAFF_PASSWORD)


def test_update_unknown_or_borrower_account_is_not_found(
    staff: StaffService, identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    admin, _ = first_admin(staff, mailbox)
    identity.signup("amina@example.com", PASSWORD)
    borrower = identity.verify_email(last_link_token(mailbox)).me.id
    for target in (borrower, "not-a-uuid", "00000000-0000-4000-8000-000000000000"):
        with pytest.raises(NotFound):
            staff.update(admin, target, active=False)


# --- Sessions and sign-in ------------------------------------------------------------------


def test_staff_sessions_end_after_12_hours_and_do_not_slide(
    staff: StaffService,
    identity: IdentityService,
    mailbox: InMemoryEmailSender,
    clock: FixedClock,
) -> None:
    _, session = first_admin(staff, mailbox)
    clock.current += timedelta(hours=11, minutes=59)
    assert identity.resolve(session.token) is not None
    clock.current += timedelta(minutes=1)
    assert identity.resolve(session.token) is None


def test_borrower_sessions_still_slide_for_30_days(
    identity: IdentityService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    identity.signup("amina@example.com", PASSWORD)
    session = identity.verify_email(last_link_token(mailbox))
    assert datetime.fromisoformat(session.expires_at) == clock.now() + timedelta(days=30)
    clock.current += timedelta(days=29)
    assert identity.resolve(session.token) is not None
    clock.current += timedelta(days=29)
    assert identity.resolve(session.token) is not None


def test_sign_in_records_last_sign_in_at(
    staff: StaffService, identity: IdentityService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    admin, _ = first_admin(staff, mailbox)
    clock.current += timedelta(hours=1)
    identity.login("root@lendwise.test", STAFF_PASSWORD)
    [member] = staff.list_staff(admin, cursor=None, limit=10).items
    assert member.last_sign_in_at == clock.now().isoformat()
    assert member.activated_at == (clock.now() - timedelta(hours=1)).isoformat()


def test_staff_cannot_sign_in_with_google(
    staff: StaffService,
    identity: IdentityService,
    mailbox: InMemoryEmailSender,
    google: FakeGoogle,
) -> None:
    first_admin(staff, mailbox)
    google.identities["staff-token"] = GoogleIdentity(
        subject="google-sub-1", email="root@lendwise.test", email_verified=True, name="Root"
    )
    with pytest.raises(StaffGoogleSignIn):
        identity.google_sign_in("staff-token")
    # And the password still works (the Google link did not drop it).
    identity.login("root@lendwise.test", STAFF_PASSWORD)


# --- Audit ---------------------------------------------------------------------------------


def test_audit_log_records_invite_roles_deactivation_password_and_sign_in(
    staff: StaffService,
    identity: IdentityService,
    mailbox: InMemoryEmailSender,
    identity_uow: Callable[[], UnitOfWork],
) -> None:
    admin, _ = first_admin(staff, mailbox)
    member = invite(staff, admin)
    staff.set_password(last_invite_token(mailbox), STAFF_PASSWORD)
    identity.login("officer@lendwise.test", STAFF_PASSWORD)
    staff.update(admin, member, roles=["auditor"])
    staff.update(admin, member, active=False)

    assert audit_actions(identity_uow, admin.id) == [
        "staff.invited",
        "staff.password_set",
        "staff.signed_in",
    ]
    assert audit_actions(identity_uow, member) == [
        "staff.invited",
        "staff.password_set",
        "staff.signed_in",
        "staff.signed_in",
        "staff.roles_changed",
        "staff.deactivated",
    ]
    with identity_uow() as uow:
        entries = uow.audit.for_account(UUID(member))
    invited, *_, roles_changed, deactivated = entries
    assert invited.actor_id == admin.id and invited.detail == {"roles": "loan_officer"}
    assert roles_changed.detail == {"from": "loan_officer", "to": "auditor"}
    assert deactivated.actor_id == admin.id
    assert deactivated.detail == {"sessions_revoked": "2"}
    with identity_uow() as uow:
        [cli_entry, *_] = uow.audit.for_account(UUID(admin.id))
    assert cli_entry.actor_id == "cli"
