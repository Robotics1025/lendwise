"""Accounts and sessions through IdentityService (Task B8), in memory and on PostgreSQL."""

from __future__ import annotations

import logging
import re
from collections.abc import Callable
from datetime import timedelta
from uuid import uuid4

import pytest

from lending.identity.application.errors import (
    AccountRequired,
    EmailNotVerified,
    GoogleNotConfigured,
    InvalidCredentials,
    InvalidGoogleToken,
    InvalidOrExpiredCode,
    InvalidOrExpiredToken,
    InvalidSession,
    LoginLocked,
    PasswordAlreadySetError,
)
from lending.identity.application.ports import GoogleIdentity, UnitOfWork
from lending.identity.application.service import IdentityService
from lending.identity.application.staff_service import StaffService
from lending.identity.application.views import SessionView
from lending.identity.domain.account import Account, InvalidAccount
from lending.identity.infrastructure.mail import InMemoryEmailSender
from lending.shared.application.security import Actor, Role
from tests.support import ONBOARDING_CONSENTS, ONBOARDING_PROFILE, SUBMITTED_AT, FixedClock

from .conftest import (
    CODE,
    PASSWORD,
    FakeGoogle,
    fast_hasher,
    last_code,
    last_link_token,
    sign_up,
)

TOKEN_FORMAT = re.compile(r"[A-Za-z0-9_-]{16,256}")


def verified(identity: IdentityService, mailbox: InMemoryEmailSender, email: str) -> str:
    """A borrower who finished all three sign-up steps. Returns their session token."""
    return sign_up(identity, mailbox, email).token


def code_actor(identity: IdentityService, session: SessionView) -> Actor:
    actor = identity.resolve(session.token)
    assert actor is not None
    return actor


# --- Sign-up: email, code, password --------------------------------------------------------


def test_signup_emails_a_6_digit_code_and_a_link_and_stores_neither(
    identity: IdentityService,
    mailbox: InMemoryEmailSender,
    identity_uow: Callable[[], UnitOfWork],
) -> None:
    identity.signup("  Amina@Example.com ")

    [message] = mailbox.sent
    assert message.to == "amina@example.com"
    code = last_code(mailbox)
    assert re.fullmatch(r"[0-9]{6}", code) and code in message.subject
    assert "http://portal.test/verify-email?token=" in message.body
    with identity_uow() as uow:
        account = uow.accounts.get_by_email("amina@example.com")
    assert account is not None and account.email_code is not None
    assert (account.email_verified, account.password_hash) == (False, None)
    assert code not in account.email_code.code_digest
    assert account.email_code.expires_at == account.email_code.issued_at + timedelta(minutes=15)
    assert account.email_code.attempts == 0


def test_the_code_signs_in_and_works_once(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    identity.signup("amina@example.com")
    code = last_code(mailbox)

    session = identity.verify_email_code("AMINA@example.com", code)

    assert TOKEN_FORMAT.fullmatch(session.token)
    assert session.me.email_verified and session.me.roles == ("borrower",)
    assert identity.me(code_actor(identity, session)) == session.me
    with pytest.raises(InvalidOrExpiredCode, match=r"^That code is wrong or has expired\.$"):
        identity.verify_email_code("amina@example.com", code)
    # The emailed link was spent with it.
    with pytest.raises(InvalidOrExpiredToken):
        identity.verify_email(last_link_token(mailbox))


def test_the_link_still_verifies_and_retires_the_code(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    identity.signup("amina@example.com")
    code = last_code(mailbox)
    session = identity.verify_email(last_link_token(mailbox))
    assert session.me.email_verified
    with pytest.raises(InvalidOrExpiredCode):
        identity.verify_email_code("amina@example.com", code)
    with pytest.raises(InvalidOrExpiredToken):
        identity.verify_email(last_link_token(mailbox))


def test_the_code_expires_after_15_minutes(
    identity: IdentityService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    identity.signup("amina@example.com")
    clock.current += timedelta(minutes=15)
    with pytest.raises(InvalidOrExpiredCode):
        identity.verify_email_code("amina@example.com", last_code(mailbox))


def wrong(code: str) -> str:
    return f"{(int(code) + 1) % 1_000_000:06d}"


def test_five_wrong_guesses_kill_the_code(
    identity: IdentityService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    identity.signup("amina@example.com")
    code = last_code(mailbox)
    for _ in range(5):
        with pytest.raises(InvalidOrExpiredCode):
            identity.verify_email_code("amina@example.com", wrong(code))
    with pytest.raises(InvalidOrExpiredCode):
        identity.verify_email_code("amina@example.com", code)

    # A resend (after the 60 s cooldown) issues a fresh, working code.
    clock.current += timedelta(seconds=60)
    identity.resend_verification("amina@example.com")
    assert identity.verify_email_code("amina@example.com", last_code(mailbox)).me.email_verified


def test_four_wrong_guesses_still_allow_the_right_code(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    identity.signup("amina@example.com")
    code = last_code(mailbox)
    for _ in range(4):
        with pytest.raises(InvalidOrExpiredCode):
            identity.verify_email_code("amina@example.com", wrong(code))
    assert identity.verify_email_code("amina@example.com", code).me.email_verified


@pytest.mark.parametrize(
    ("email", "code"),
    [
        ("nobody@example.com", "123456"),
        ("not an email", "123456"),
        ("amina@example.com", "12345"),
        ("amina@example.com", "12345a"),
    ],
)
def test_unknown_emails_and_malformed_codes_get_the_same_error(
    identity: IdentityService, mailbox: InMemoryEmailSender, email: str, code: str
) -> None:
    identity.signup("amina@example.com")
    with pytest.raises(InvalidOrExpiredCode, match=r"^That code is wrong or has expired\.$"):
        identity.verify_email_code(email, code)


def test_a_staff_account_never_gets_or_redeems_a_code(
    identity: IdentityService, staff: StaffService, mailbox: InMemoryEmailSender
) -> None:
    staff.invite_from_cli(email="root@lendwise.test", full_name="Root Admin", roles=["admin"])
    sent = len(mailbox.sent)
    identity.signup("root@lendwise.test")
    identity.resend_verification("root@lendwise.test")
    assert len(mailbox.sent) == sent
    with pytest.raises(InvalidOrExpiredCode):
        identity.verify_email_code("root@lendwise.test", "123456")


def test_resend_replaces_the_code(
    identity: IdentityService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    identity.signup("amina@example.com")
    first = last_code(mailbox)
    clock.current += timedelta(seconds=60)
    identity.resend_verification("amina@example.com")
    second = last_code(mailbox)
    if first != second:  # a 1-in-a-million collision would make this check meaningless
        with pytest.raises(InvalidOrExpiredCode):
            identity.verify_email_code("amina@example.com", first)
    assert identity.verify_email_code("amina@example.com", second).me.email_verified


def test_resend_waits_60_seconds_between_codes(
    identity: IdentityService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    identity.signup("amina@example.com")
    identity.resend_verification("amina@example.com")
    clock.current += timedelta(seconds=59)
    identity.resend_verification("amina@example.com")
    assert len(mailbox.sent) == 1
    clock.current += timedelta(seconds=1)
    identity.resend_verification("amina@example.com")
    assert len(mailbox.sent) == 2


def test_verification_emails_are_limited_to_3_an_hour(
    identity: IdentityService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    identity.signup("amina@example.com")
    for _ in range(5):
        clock.current += timedelta(minutes=1)
        identity.resend_verification("amina@example.com")
    assert len(mailbox.sent) == 3

    clock.current += timedelta(hours=1)
    identity.resend_verification("AMINA@example.com")
    assert len(mailbox.sent) == 4


def test_signup_does_not_reveal_existing_accounts(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    verified(identity, mailbox, "amina@example.com")

    # Same (empty) answer; the owner is told they already have an account.
    assert identity.signup("amina@example.com") is None
    assert mailbox.sent[-1].subject == "You already have an account"
    assert "verify-email" not in mailbox.sent[-1].body
    assert not CODE.findall(mailbox.sent[-1].body)
    assert identity.login("amina@example.com", PASSWORD).me.email == "amina@example.com"


def test_signup_again_before_verifying_sends_a_fresh_code(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    identity.signup("amina@example.com")
    first_token = last_link_token(mailbox)
    identity.signup("amina@example.com")

    assert len(mailbox.sent) == 2
    with pytest.raises(InvalidOrExpiredToken):  # replaced by the newer link
        identity.verify_email(first_token)
    assert identity.verify_email_code("amina@example.com", last_code(mailbox)).me.email_verified


def test_signup_after_an_abandoned_password_step_sends_a_new_code(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    identity.signup("amina@example.com")
    identity.verify_email_code("amina@example.com", last_code(mailbox))  # never set a password

    identity.signup("amina@example.com")
    assert mailbox.sent[-1].subject.startswith("Your verification code")
    session = identity.verify_email_code("amina@example.com", last_code(mailbox))
    me = identity.set_first_password(code_actor(identity, session), PASSWORD)
    assert me.email == "amina@example.com"
    assert identity.login("amina@example.com", PASSWORD).me.id == me.id


def test_resend_is_silent_for_unknown_or_finished_addresses(
    identity: IdentityService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    verified(identity, mailbox, "amina@example.com")
    sent = len(mailbox.sent)
    clock.current += timedelta(minutes=5)
    identity.resend_verification("amina@example.com")
    identity.resend_verification("nobody@example.com")
    identity.resend_verification("not an email")
    assert len(mailbox.sent) == sent


# --- Step 3: the first password -------------------------------------------------------------


def test_the_first_password_is_set_once(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    identity.signup("amina@example.com")
    actor = code_actor(
        identity, identity.verify_email_code("amina@example.com", last_code(mailbox))
    )

    identity.set_first_password(actor, PASSWORD)

    with pytest.raises(PasswordAlreadySetError):
        identity.set_first_password(actor, "another long password")
    with pytest.raises(InvalidCredentials):
        identity.login("amina@example.com", "another long password")
    identity.login("amina@example.com", PASSWORD)


@pytest.mark.parametrize("password", ["p" * 9, "p" * 129])
def test_password_length_bounds(
    identity: IdentityService, mailbox: InMemoryEmailSender, password: str
) -> None:
    identity.signup("amina@example.com")
    actor = code_actor(
        identity, identity.verify_email_code("amina@example.com", last_code(mailbox))
    )
    with pytest.raises(InvalidAccount, match="10 to 128"):
        identity.set_first_password(actor, password)


def test_a_google_account_without_a_password_may_set_one(
    identity: IdentityService, google: FakeGoogle
) -> None:
    google.identities["tok"] = google_identity()
    session = identity.google_sign_in("tok")
    identity.set_first_password(code_actor(identity, session), PASSWORD)
    assert identity.login("amina@example.com", PASSWORD).me.id == session.me.id


def test_dev_header_actors_cannot_set_a_password(identity: IdentityService) -> None:
    with pytest.raises(AccountRequired):
        identity.set_first_password(Actor("officer-1", frozenset({Role.ADMIN})), PASSWORD)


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


def test_an_account_without_a_password_gets_the_generic_error(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    identity.signup("amina@example.com")  # step 1 only
    with pytest.raises(InvalidCredentials, match="email or password is incorrect"):
        identity.login("amina@example.com", PASSWORD)
    identity.verify_email_code("amina@example.com", last_code(mailbox))  # step 2, no password
    with pytest.raises(InvalidCredentials, match="email or password is incorrect"):
        identity.login("amina@example.com", PASSWORD)


def test_a_legacy_unverified_account_gets_403_only_with_the_right_password(
    identity: IdentityService, identity_uow: Callable[[], UnitOfWork]
) -> None:
    """Accounts that chose a password at sign-up before the code flow existed."""
    with identity_uow() as uow:
        uow.accounts.add(
            Account(
                id=uuid4(),
                email="amina@example.com",
                email_verified=False,
                roles=frozenset({"borrower"}),
                created_at=SUBMITTED_AT,
                password_hash=fast_hasher().hash(PASSWORD),
            )
        )
        uow.commit()
    with pytest.raises(InvalidCredentials):
        identity.login("amina@example.com", "wrong password!!")
    with pytest.raises(EmailNotVerified):
        identity.login("amina@example.com", PASSWORD)


def test_four_failed_logins_stay_invalid_credentials_and_success_resets_counter(
    identity: IdentityService,
    mailbox: InMemoryEmailSender,
    identity_uow: Callable[[], UnitOfWork],
) -> None:
    verified(identity, mailbox, "amina@example.com")
    for _ in range(4):
        with pytest.raises(InvalidCredentials):
            identity.login("amina@example.com", "wrong password!!")
    with identity_uow() as uow:
        account = uow.accounts.get_by_email("amina@example.com")
    assert account is not None and account.password_failures == 4
    assert account.password_locked_until is None

    assert identity.login("amina@example.com", PASSWORD).me.email == "amina@example.com"
    with identity_uow() as uow:
        account = uow.accounts.get_by_email("amina@example.com")
    assert account is not None and account.password_failures == 0

    for _ in range(4):
        with pytest.raises(InvalidCredentials):
            identity.login("amina@example.com", "wrong password!!")


def test_fifth_failed_login_locks_even_the_right_password_until_expiry(
    identity: IdentityService,
    mailbox: InMemoryEmailSender,
    clock: FixedClock,
    identity_uow: Callable[[], UnitOfWork],
) -> None:
    verified(identity, mailbox, "amina@example.com")
    for _ in range(4):
        with pytest.raises(InvalidCredentials):
            identity.login("amina@example.com", "wrong password!!")
    with pytest.raises(LoginLocked) as caught:
        identity.login("amina@example.com", "wrong password!!")
    assert (caught.value.status_code, caught.value.error_code) == (429, "login_locked")

    clock.current += timedelta(minutes=14, seconds=59)
    with pytest.raises(LoginLocked):
        identity.login("amina@example.com", PASSWORD)

    clock.current += timedelta(seconds=1)
    assert identity.login("amina@example.com", PASSWORD).me.email == "amina@example.com"
    with identity_uow() as uow:
        account = uow.accounts.get_by_email("amina@example.com")
    assert account is not None
    assert (account.password_failures, account.password_locked_until) == (0, None)


def test_locked_account_still_verifies_dummy_hash_for_timing_parity(
    identity_uow: Callable[[], UnitOfWork], clock: FixedClock, mailbox: InMemoryEmailSender
) -> None:
    from .conftest import settings

    class SpyHasher:
        def __init__(self) -> None:
            self._inner = fast_hasher()
            self.verify_calls = 0

        def hash(self, password: str) -> str:
            return self._inner.hash(password)

        def verify(self, password_hash: str, password: str) -> bool:
            self.verify_calls += 1
            return self._inner.verify(password_hash, password)

        def needs_rehash(self, password_hash: str) -> bool:
            return self._inner.needs_rehash(password_hash)

    hasher = SpyHasher()
    service = IdentityService(
        uow_factory=identity_uow,
        clock=clock,
        hasher=hasher,
        email=mailbox,
        settings=settings(),
        google=None,
    )
    verified(service, mailbox, "amina@example.com")
    for _ in range(5):
        with pytest.raises((InvalidCredentials, LoginLocked)):
            service.login("amina@example.com", "wrong password!!")
    calls_before = hasher.verify_calls
    with pytest.raises(LoginLocked):
        service.login("amina@example.com", PASSWORD)
    assert hasher.verify_calls == calls_before + 1


def test_password_reset_clears_login_lockout(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    verified(identity, mailbox, "amina@example.com")
    for _ in range(4):
        with pytest.raises(InvalidCredentials):
            identity.login("amina@example.com", "wrong password!!")
    with pytest.raises(LoginLocked):
        identity.login("amina@example.com", "wrong password!!")

    identity.forgot_password("amina@example.com")
    code = re.findall(r"password reset code is ([0-9]{6})", mailbox.sent[-1].body)[-1]
    token = identity.verify_reset_code("amina@example.com", code).reset_token
    new_password = "a brand new passphrase"
    identity.reset_password(token, new_password)
    assert identity.login("amina@example.com", new_password).me.email == "amina@example.com"


class _SwitchableFailingSender(InMemoryEmailSender):
    def __init__(self) -> None:
        super().__init__()
        self.fail = False
        self.attempted_subjects: list[str] = []

    def send(self, *, to: str, subject: str, body: str) -> None:
        self.attempted_subjects.append(subject)
        if self.fail:
            raise RuntimeError("smtp down")
        super().send(to=to, subject=subject, body=body)


def test_failed_verification_and_reset_emails_never_log_otp(
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
    caplog: pytest.LogCaptureFixture,
) -> None:
    from .conftest import settings

    sender = _SwitchableFailingSender()
    service = IdentityService(
        uow_factory=identity_uow,
        clock=clock,
        hasher=fast_hasher(),
        email=sender,
        settings=settings(),
        google=None,
    )
    caplog.set_level(logging.DEBUG, logger="lending.identity.application.service")

    sender.fail = True
    service.signup("amina@example.com")
    signup_otp = re.findall(r"[0-9]{6}", sender.attempted_subjects[-1])[-1]
    assert len(caplog.records) == 1
    assert caplog.records[-1].getMessage() == "could not send verification email"
    assert signup_otp not in caplog.records[-1].getMessage()
    assert signup_otp not in (caplog.records[-1].exc_text or "")
    assert not re.search(r"\b[0-9]{6}\b", caplog.records[-1].getMessage())

    sender.fail = False
    caplog.clear()
    clock.current += timedelta(minutes=2)
    verified(service, sender, "amina@example.com")
    sender.fail = True
    service.forgot_password("amina@example.com")
    reset_otp = re.findall(r"[0-9]{6}", sender.attempted_subjects[-1])[-1]
    assert len(caplog.records) == 1
    assert caplog.records[-1].getMessage() == "could not send password_reset email"
    assert reset_otp not in caplog.records[-1].getMessage()
    assert reset_otp not in (caplog.records[-1].exc_text or "")
    assert not re.search(r"\b[0-9]{6}\b", caplog.records[-1].getMessage())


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


def test_google_verifies_an_account_stuck_at_the_code_step(
    identity: IdentityService, google: FakeGoogle
) -> None:
    identity.signup("amina@example.com")  # maybe not the owner of the address
    google.identities["tok"] = google_identity()

    session = identity.google_sign_in("tok")

    assert session.me.email_verified
    identity.set_first_password(code_actor(identity, session), PASSWORD)
    assert identity.login("amina@example.com", PASSWORD).me.id == session.me.id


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

CONSENTS = ONBOARDING_CONSENTS


def test_onboarding_completes_the_profile(
    identity: IdentityService, mailbox: InMemoryEmailSender
) -> None:
    actor = identity.resolve(verified(identity, mailbox, "amina@example.com"))
    assert actor is not None

    me = identity.complete_onboarding(
        actor,
        full_name="Amina Nakato",
        mobile_money_number="256772123456",
        consents=CONSENTS,
        profile=ONBOARDING_PROFILE,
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
    officer = Actor("officer-1", frozenset({Role.ADMIN}))
    assert identity.me(officer).id == "officer-1"
    with pytest.raises(AccountRequired):
        identity.complete_onboarding(
            officer,
            full_name="Officer",
            mobile_money_number="256772123456",
            consents=CONSENTS,
            profile=ONBOARDING_PROFILE,
        )
