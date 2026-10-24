"""Accounts and sessions through IdentityService (Task B8), in memory and on PostgreSQL."""

from __future__ import annotations

import re
from datetime import timedelta

import pytest

from lending.identity.application.errors import (
    AccountRequired,
    EmailNotVerified,
    GoogleNotConfigured,
    InvalidCredentials,
    InvalidGoogleToken,
    InvalidOrExpiredToken,
    InvalidSession,
)
from lending.identity.application.ports import GoogleIdentity
from lending.identity.application.service import IdentityService
from lending.identity.domain.account import InvalidAccount
from lending.identity.infrastructure.mail import InMemoryEmailSender
from lending.shared.application.security import Actor, Role
from tests.support import FixedClock

from .conftest import PASSWORD, FakeGoogle, last_link_token

TOKEN_FORMAT = re.compile(r"[A-Za-z0-9_-]{16,256}")


def verified(identity: IdentityService, mailbox: InMemoryEmailSender, email: str) -> str:
    identity.signup(email, PASSWORD)
    return identity.verify_email(last_link_token(mailbox)).token


# --- Sign-up and verification --------------------------------------------------------------


def test_signup_sends_a_single_use_verification_link_to_the_portal(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    identity.signup("  Amina@Example.com ", PASSWORD)

    [message] = mailbox.sent
    assert message.to == "amina@example.com"
    assert "http://portal.test/verify-email?token=" in message.body
    session = identity.verify_email(last_link_token(mailbox))
    assert TOKEN_FORMAT.fullmatch(session.token)
    assert session.me.email_verified and session.me.roles == ("borrower",)
    assert session.me.onboarding_completed is False
    with pytest.raises(InvalidOrExpiredToken):
        identity.verify_email(last_link_token(mailbox))


def test_verification_link_expires_after_24_hours(
    identity: IdentityService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    identity.signup("amina@example.com", PASSWORD)
    clock.current += timedelta(hours=24)
    with pytest.raises(InvalidOrExpiredToken):
        identity.verify_email(last_link_token(mailbox))


@pytest.mark.parametrize("token", ["unknown-token-value-123", ""])
def test_unknown_token_is_invalid(identity: IdentityService, token: str) -> None:
    with pytest.raises(InvalidOrExpiredToken):
        identity.verify_email(token)


def test_signup_does_not_reveal_existing_accounts(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    verified(identity, mailbox, "amina@example.com")

    # Same (empty) answer; the owner is told they already have an account.
    assert identity.signup("amina@example.com", "another long password") is None
    assert mailbox.sent[-1].subject == "You already have an account"
    assert "verify-email" not in mailbox.sent[-1].body
    # The password was not changed by the second sign-up.
    with pytest.raises(InvalidCredentials):
        identity.login("amina@example.com", "another long password")
    assert identity.login("amina@example.com", PASSWORD).me.email == "amina@example.com"


def test_signup_again_before_verifying_resends_and_keeps_the_first_password(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    identity.signup("amina@example.com", PASSWORD)
    first_token = last_link_token(mailbox)
    identity.signup("amina@example.com", "attacker chosen password")

    with pytest.raises(InvalidOrExpiredToken):  # replaced by the newer link
        identity.verify_email(first_token)
    identity.verify_email(last_link_token(mailbox))
    with pytest.raises(InvalidCredentials):
        identity.login("amina@example.com", "attacker chosen password")
    identity.login("amina@example.com", PASSWORD)


@pytest.mark.parametrize("password", ["p" * 9, "p" * 129])
def test_password_length_bounds(identity: IdentityService, password: str) -> None:
    with pytest.raises(InvalidAccount, match="10 to 128"):
        identity.signup("amina@example.com", password)


def test_verification_emails_are_limited_to_3_an_hour(
    identity: IdentityService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    identity.signup("amina@example.com", PASSWORD)
    for _ in range(5):
        identity.resend_verification("amina@example.com")
    assert len(mailbox.sent) == 3

    clock.current += timedelta(hours=1, seconds=1)
    identity.resend_verification("AMINA@example.com")
    assert len(mailbox.sent) == 4


def test_resend_is_silent_for_unknown_or_verified_addresses(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    verified(identity, mailbox, "amina@example.com")
    sent = len(mailbox.sent)
    identity.resend_verification("amina@example.com")
    identity.resend_verification("nobody@example.com")
    identity.resend_verification("not an email")
    assert len(mailbox.sent) == sent


# --- Login ---------------------------------------------------------------------------------


def test_wrong_password_and_unknown_email_get_the_same_error(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    verified(identity, mailbox, "amina@example.com")
    errors = []
    for email, password in (
        ("amina@example.com", "wrong password!!"),
        ("nobody@example.com", PASSWORD),
        ("not-an-email", PASSWORD),
    ):
        with pytest.raises(InvalidCredentials) as caught:
            identity.login(email, password)
        errors.append(str(caught.value))
    assert len(set(errors)) == 1


def test_unverified_account_gets_403_only_with_the_right_password(
    identity: IdentityService,
) -> None:
    identity.signup("amina@example.com", PASSWORD)
    with pytest.raises(InvalidCredentials):
        identity.login("amina@example.com", "wrong password!!")
    with pytest.raises(EmailNotVerified):
        identity.login("amina@example.com", PASSWORD)


# --- Sessions ------------------------------------------------------------------------------


def test_session_resolves_slides_and_expires(
    identity: IdentityService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    token = verified(identity, mailbox, "amina@example.com")

    actor = identity.resolve(token)
    assert actor is not None and actor.has(Role.BORROWER) and actor.email == "amina@example.com"

    clock.current += timedelta(days=29)
    assert identity.resolve(token) is not None  # used: now valid until day 59
    clock.current += timedelta(days=29)
    assert identity.resolve(token) is not None
    clock.current += timedelta(days=30)
    assert identity.resolve(token) is None  # 30 idle days


def test_logout_revokes_the_session(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    token = verified(identity, mailbox, "amina@example.com")
    other = identity.login("amina@example.com", PASSWORD).token

    identity.logout(token)

    assert identity.resolve(token) is None
    assert identity.resolve(other) is not None
    with pytest.raises(InvalidSession):
        identity.logout(token)


def test_unknown_token_does_not_resolve(identity: IdentityService) -> None:
    assert identity.resolve("A" * 43) is None


# --- Google --------------------------------------------------------------------------------


def google_identity(subject: str = "g-1", email: str = "amina@example.com") -> GoogleIdentity:
    return GoogleIdentity(subject=subject, email=email, email_verified=True, name="Amina N")


def test_google_creates_a_verified_account(identity: IdentityService, google: FakeGoogle) -> None:
    google.identities["tok"] = google_identity()

    session = identity.google_sign_in("tok")

    assert session.me.email_verified and session.me.display_name == "Amina N"
    assert identity.google_sign_in("tok").me.id == session.me.id


def test_google_links_to_an_existing_verified_account(
    identity: IdentityService, mailbox: InMemoryEmailSender, google: FakeGoogle
) -> None:
    password_session = verified(identity, mailbox, "amina@example.com")
    google.identities["tok"] = google_identity()

    session = identity.google_sign_in("tok")

    actor = identity.resolve(password_session)
    assert actor is not None and session.me.id == actor.id
    identity.login("amina@example.com", PASSWORD)  # the password still works


def test_google_on_an_unverified_account_drops_the_unproven_password(
    identity: IdentityService, google: FakeGoogle
) -> None:
    identity.signup("amina@example.com", PASSWORD)  # maybe not the owner of the address
    google.identities["tok"] = google_identity()

    session = identity.google_sign_in("tok")

    assert session.me.email_verified
    with pytest.raises(InvalidCredentials):
        identity.login("amina@example.com", PASSWORD)


def test_google_rejects_unverified_email_and_bad_tokens(
    identity: IdentityService, google: FakeGoogle
) -> None:
    google.identities["unverified"] = GoogleIdentity("g-2", "x@example.com", False, None)
    with pytest.raises(InvalidGoogleToken):
        identity.google_sign_in("unverified")
    with pytest.raises(InvalidGoogleToken):
        identity.google_sign_in("forged")


def test_email_linked_to_another_google_subject_is_rejected(
    identity: IdentityService, google: FakeGoogle
) -> None:
    google.identities["first"] = google_identity(subject="g-1")
    google.identities["second"] = google_identity(subject="g-2")
    identity.google_sign_in("first")
    with pytest.raises(InvalidGoogleToken, match="different Google account"):
        identity.google_sign_in("second")


def test_google_not_configured(
    identity_uow: object, clock: FixedClock, mailbox: InMemoryEmailSender
) -> None:
    from .conftest import fast_hasher, settings

    service = IdentityService(
        uow_factory=identity_uow,  # type: ignore[arg-type]
        clock=clock,
        hasher=fast_hasher(),
        email=mailbox,
        settings=settings(),
        google=None,
    )
    with pytest.raises(GoogleNotConfigured):
        service.google_sign_in("anything")


# --- Me and onboarding ---------------------------------------------------------------------

CONSENTS = {"privacy_notice": True, "credit_reference_check": True, "marketing": False}


def test_onboarding_completes_the_profile(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    actor = identity.resolve(verified(identity, mailbox, "amina@example.com"))
    assert actor is not None

    me = identity.complete_onboarding(
        actor, full_name="Amina Nakato", mobile_money_number="256772123456", consents=CONSENTS
    )

    assert (me.onboarding_completed, me.display_name, me.mobile_money_number) == (
        True,
        "Amina Nakato",
        "256772123456",
    )
    assert identity.me(actor) == me


def test_staff_dev_actor_gets_a_me_without_account_and_cannot_onboard(
    identity: IdentityService,
) -> None:
    officer = Actor("officer-1", frozenset({Role.LOAN_OFFICER}))
    assert identity.me(officer).id == "officer-1"
    with pytest.raises(AccountRequired):
        identity.complete_onboarding(
            officer, full_name="Officer", mobile_money_number="256772123456", consents=CONSENTS
        )
