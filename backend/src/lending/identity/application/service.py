"""Sign-up, email verification, sign-in (password or Google), sessions, onboarding.

Borrowers sign up here; staff are invited (see `staff_service`) and sign in with a password only.

Contract: docs/api/mvp-contract.md "Accounts and sign-in". Answers never reveal whether an email
has an account: sign-up and resend always succeed, and login gives the same error for an unknown
email as for a wrong password (and spends the same hashing work).
"""

from __future__ import annotations

import logging
import secrets
from collections.abc import Callable
from datetime import datetime, timedelta
from uuid import UUID, uuid4

from lending.identity.application.errors import (
    AccountDisabled,
    AccountRequired,
    EmailNotVerified,
    GoogleNotConfigured,
    InvalidCredentials,
    InvalidGoogleToken,
    InvalidOrExpiredToken,
    InvalidSession,
    StaffGoogleSignIn,
)
from lending.identity.application.ports import (
    AuditEntry,
    EmailSender,
    GoogleTokenVerifier,
    PasswordHasher,
    UnitOfWork,
)
from lending.identity.application.settings import IdentitySettings
from lending.identity.application.views import MeView, SessionView
from lending.identity.domain.account import (
    Account,
    InvalidAccount,
    Session,
    VerificationToken,
    check_password_policy,
    digest,
    normalise_email,
)
from lending.identity.domain.verification import IdentityStatus
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import Clock
from lending.shared.application.security import Actor, Role

logger = logging.getLogger(__name__)

BORROWER_ROLES = frozenset({Role.BORROWER.value})
_RATE_WINDOW = timedelta(hours=1)


def new_secret() -> str:
    """32 random bytes, URL-safe base64 (43 characters of [A-Za-z0-9_-])."""
    return secrets.token_urlsafe(32)


class IdentityService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        clock: Clock,
        hasher: PasswordHasher,
        email: EmailSender,
        settings: IdentitySettings,
        google: GoogleTokenVerifier | None,
        new_id: Callable[[], UUID] = uuid4,
    ) -> None:
        self._uow_factory = uow_factory
        self._clock = clock
        self._hasher = hasher
        self._email = email
        self._settings = settings
        self._google = google
        self._new_id = new_id
        # Verified against when the email is unknown, so timing does not reveal accounts.
        self._dummy_hash = hasher.hash(new_secret())

    # --- Email and password --------------------------------------------------------------

    def signup(self, email: str, password: str) -> None:
        """Always 'verification sent'. A verified address gets a 'you have an account' email."""
        check_password_policy(password)
        address = normalise_email(email)
        now = self._clock.now()
        outgoing: Callable[[], None] | None = None
        try:
            with self._uow_factory() as uow:
                existing = uow.accounts.get_by_email(address)
                if not self._may_email(uow, address, now):
                    return
                if existing is not None and existing.is_staff:
                    return  # staff are invited by an admin; never through public sign-up
                if existing is None:
                    account = Account(
                        id=self._new_id(),
                        email=address,
                        email_verified=False,
                        roles=BORROWER_ROLES,
                        created_at=now,
                        password_hash=self._hasher.hash(password),
                    )
                    uow.accounts.add(account)
                    outgoing = self._stage_verification(uow, account, now)
                elif existing.email_verified:
                    outgoing = self._stage_notice(uow, address, now)
                else:
                    # Never change the password of an unverified account here: that would let
                    # anyone who knows the address set the password the owner later verifies.
                    outgoing = self._stage_verification(uow, existing, now)
                uow.commit()
        except Conflict:
            return  # a concurrent sign-up for the same address won; same answer either way
        if outgoing is not None:
            outgoing()

    def resend_verification(self, email: str) -> None:
        """Always accepted. Sends only to an unverified account, at most 3 emails an hour."""
        try:
            address = normalise_email(email)
        except InvalidAccount:
            return
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = uow.accounts.get_by_email(address)
            if (
                account is None
                or account.is_staff
                or account.email_verified
                or not self._may_email(uow, address, now)
            ):
                return
            outgoing = self._stage_verification(uow, account, now)
            uow.commit()
        outgoing()

    def verify_email(self, token: str) -> SessionView:
        now = self._clock.now()
        with self._uow_factory() as uow:
            record = uow.tokens.get(digest(token))
            if record is None or not record.usable(now):
                raise InvalidOrExpiredToken("this link is invalid, used or expired")
            if not uow.tokens.mark_used(record.token_hash, now):
                raise InvalidOrExpiredToken("this link is invalid, used or expired")
            account = uow.accounts.get(record.account_id)
            if account is None:
                raise InvalidOrExpiredToken("this link is invalid, used or expired")
            if not account.active:
                raise AccountDisabled("this account has been deactivated")
            account.verify_email()
            uow.accounts.update(account)
            session = start_session(uow, account, now)
            uow.commit()
        return session

    def login(self, email: str, password: str) -> SessionView:
        try:
            address = normalise_email(email)
        except InvalidAccount:
            address = None
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = None if address is None else uow.accounts.get_by_email(address)
            if account is None or account.password_hash is None:
                self._hasher.verify(self._dummy_hash, password)
                raise InvalidCredentials("email or password is incorrect")
            if not self._hasher.verify(account.password_hash, password):
                raise InvalidCredentials("email or password is incorrect")
            # Only after the password is proven, so this cannot be used to probe addresses.
            if not account.active:
                raise AccountDisabled("this account has been deactivated")
            if not account.email_verified:
                raise EmailNotVerified("confirm your email address before signing in")
            if self._hasher.needs_rehash(account.password_hash):
                account.password_hash = self._hasher.hash(password)
                uow.accounts.update(account)
            session = start_session(uow, account, now)
            uow.commit()
        return session

    # --- Google (Firebase Authentication) --------------------------------------------------

    def google_sign_in(self, id_token: str) -> SessionView:
        if self._google is None:
            raise GoogleNotConfigured("Google sign-in is not configured on this server")
        identity = self._google.verify(id_token)
        if not identity.email_verified:
            raise InvalidGoogleToken("the Google account email is not verified")
        address = normalise_email(identity.email)
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = uow.accounts.get_by_google_subject(identity.subject)
            if account is None:
                account = uow.accounts.get_by_email(address)
                if account is None:
                    account = Account(
                        id=self._new_id(),
                        email=address,
                        email_verified=True,
                        roles=BORROWER_ROLES,
                        created_at=now,
                        google_subject=identity.subject,
                        display_name=(identity.name or "").strip()[:100] or None,
                    )
                    uow.accounts.add(account)
                else:
                    if account.is_staff:
                        raise StaffGoogleSignIn("staff sign in with email and password")
                    try:
                        account.link_google(identity.subject, display_name=identity.name)
                    except InvalidAccount as error:
                        raise InvalidGoogleToken(str(error)) from None
                    uow.tokens.revoke_unused(account.id, now)
                    uow.accounts.update(account)
            elif account.is_staff:
                raise StaffGoogleSignIn("staff sign in with email and password")
            if not account.active:
                raise AccountDisabled("this account has been deactivated")
            session = start_session(uow, account, now)
            uow.commit()
        return session

    # --- Sessions --------------------------------------------------------------------------

    def resolve(self, token: str) -> Actor | None:
        """The caller behind a bearer token.

        Borrower sessions slide (30 days from last use); staff sessions end 12 hours after
        sign-in. A deactivated account has no valid session, even one missed by revocation.
        """
        now = self._clock.now()
        with self._uow_factory() as uow:
            session = uow.sessions.get(digest(token))
            if session is None or not session.active(now):
                return None
            account = uow.accounts.get(session.account_id)
            if account is None or not account.active:
                return None
            if account.is_staff:
                if now >= session.created_at + account.session_ttl:
                    return None
            elif session.slide(now):
                uow.sessions.update(session)
                uow.commit()
        return actor_of(account)

    def logout(self, token: str) -> None:
        now = self._clock.now()
        with self._uow_factory() as uow:
            session = uow.sessions.get(digest(token))
            if session is None or not session.active(now):
                raise InvalidSession("session is invalid or expired")
            session.revoke(now)
            uow.sessions.update(session)
            uow.commit()

    # --- Profile ---------------------------------------------------------------------------

    def me(self, actor: Actor) -> MeView:
        try:
            account_id = UUID(actor.id)
        except ValueError:
            return MeView.of_actor(actor)
        with self._uow_factory() as uow:
            account = uow.accounts.get(account_id)
            if account is None:
                return MeView.of_actor(actor)
            return MeView.of_account(account, identity_status(uow, account.id))

    def complete_onboarding(
        self, actor: Actor, *, full_name: str, mobile_money_number: str, consents: dict[str, bool]
    ) -> MeView:
        if not actor.has(Role.BORROWER):
            raise AccountRequired("onboarding is for borrower accounts")
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = self._load_account(uow, actor)
            account.complete_onboarding(
                full_name=full_name,
                mobile_money_number=mobile_money_number,
                consents=consents,
                notice_versions=dict(self._settings.notice_versions),
                at=now,
            )
            uow.accounts.update(account)
            status = identity_status(uow, account.id)
            uow.commit()
        return MeView.of_account(account, status)

    # --- Internals -------------------------------------------------------------------------

    @staticmethod
    def _load_account(uow: UnitOfWork, actor: Actor) -> Account:
        try:
            account = uow.accounts.get(UUID(actor.id))
        except ValueError:
            account = None
        if account is None:
            raise AccountRequired("sign in with a borrower account first")
        return account

    def _may_email(self, uow: UnitOfWork, address: str, now: datetime) -> bool:
        sent = uow.email_log.count_since(address, now - _RATE_WINDOW)
        return sent < self._settings.verification_emails_per_hour

    def _stage_verification(
        self, uow: UnitOfWork, account: Account, now: datetime
    ) -> Callable[[], None]:
        secret = new_secret()
        uow.tokens.revoke_unused(account.id, now)
        uow.tokens.add(VerificationToken.issue(digest(secret), account.id, now))
        uow.email_log.add(account.email, now)
        link = f"{self._settings.borrower_portal_url}/verify-email?token={secret}"
        body = (
            "Confirm your email address to finish creating your account:\n\n"
            f"{link}\n\n"
            "The link works once and expires in 24 hours. "
            "If you did not create an account, ignore this email and no account will be activated."
        )
        return self._sender(account.email, "Confirm your email address", body)

    def _stage_notice(self, uow: UnitOfWork, address: str, now: datetime) -> Callable[[], None]:
        uow.email_log.add(address, now)
        body = (
            "Someone tried to create an account with this email address, but you already have "
            f"one. Sign in at {self._settings.borrower_portal_url}/signin.\n\n"
            "If this was not you, you can ignore this email."
        )
        return self._sender(address, "You already have an account", body)

    def _sender(self, to: str, subject: str, body: str) -> Callable[[], None]:
        def send() -> None:
            # After commit; a failed send never changes the answer the caller sees.
            try:
                self._email.send(to=to, subject=subject, body=body)
            except Exception:
                logger.exception("could not send %r email", subject)

        return send


def start_session(uow: UnitOfWork, account: Account, now: datetime) -> SessionView:
    """Open a session (12 h for staff, 30 days sliding for borrowers) and record the sign-in."""
    secret = new_secret()
    session = Session.start(digest(secret), account.id, now, account.session_ttl)
    uow.sessions.add(session)
    uow.accounts.record_sign_in(account.id, now)
    account.last_sign_in_at = now
    if account.is_staff:
        uow.audit.append(AuditEntry(now, str(account.id), "staff.signed_in", account.id))
    return SessionView(
        token=secret,
        expires_at=session.expires_at.isoformat(),
        me=MeView.of_account(account, identity_status(uow, account.id)),
    )


def identity_status(uow: UnitOfWork, account_id: UUID) -> IdentityStatus:
    verification = uow.verifications.get(account_id)
    return IdentityStatus.NOT_STARTED if verification is None else verification.status


def actor_of(account: Account) -> Actor:
    return Actor(
        id=str(account.id),
        roles=frozenset(Role(role) for role in account.roles),
        email=account.email,
        email_verified=account.email_verified,
        display_name=account.display_name,
    )
