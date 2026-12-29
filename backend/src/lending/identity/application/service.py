"""Sign-up, email verification, sign-in (password or Google), sessions, onboarding.

Borrowers sign up here; staff are invited (see `staff_service`) and sign in with a password only.

Contract: docs/api/mvp-contract.md "Accounts and sign-in". Answers never reveal whether an email
has an account: sign-up and resend always succeed, and login gives the same error for an unknown
email as for a wrong password (and spends the same hashing work).
"""

from __future__ import annotations

import logging
import secrets
from collections.abc import Callable, Mapping
from datetime import datetime, timedelta
from uuid import UUID, uuid4

from lending.identity.application.errors import (
    INVALID_CODE_DETAIL,
    INVALID_RESET_TOKEN_DETAIL,
    AccountDisabled,
    AccountRequired,
    EmailNotVerified,
    GoogleNotConfigured,
    IdentityMismatch,
    InvalidCredentials,
    InvalidGoogleToken,
    InvalidOrExpiredCode,
    InvalidOrExpiredToken,
    InvalidPhoneToken,
    InvalidPin,
    InvalidReferralCode,
    InvalidSession,
    LoginLocked,
    NinGenderMismatch,
    PasswordAlreadySetError,
    PayoutNumberMismatchError,
    PhoneNotConfigured,
    PhoneNotRegistered,
    PinLocked,
    ProfileLockedError,
    StaffGoogleSignIn,
    UnknownDistrict,
    WrongCurrentPassword,
)
from lending.identity.application.payment_methods import PaymentMethodService
from lending.identity.application.ports import (
    AuditEntry,
    EmailSender,
    GoogleTokenVerifier,
    PasswordHasher,
    PhoneTokenVerifier,
    UnitOfWork,
)
from lending.identity.application.settings import IdentitySettings
from lending.identity.application.views import (
    MeView,
    PhoneStatusView,
    PhoneVerificationView,
    ReferralsView,
    ReferralView,
    ResetCodeView,
    SessionView,
)
from lending.identity.domain.account import (
    BORROWER_ROLE,
    EMAIL_CODE,
    Account,
    BorrowerProfile,
    CodePurpose,
    InvalidAccount,
    PasswordAlreadySet,
    PayoutNumberMismatch,
    ProfileLocked,
    Session,
    TokenPurpose,
    VerificationToken,
    check_full_name,
    check_password_policy,
    check_pin_policy,
    digest,
    email_code_digest,
    generate_invite_code,
    mask_phone,
    normalise_email,
    normalise_login_phone,
    normalise_referral_code,
    parse_credit_profile,
)
from lending.identity.domain.events import ReferralJoined
from lending.identity.domain.verification import SUBMITTED, IdentityStatus
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import Clock
from lending.shared.application.security import Actor, Role
from lending.shared.domain.national_id import NIN_GENDER_MISMATCH, nin_matches_gender

logger = logging.getLogger(__name__)

PIN_LOCKED_DETAIL = "Too many wrong PINs. Try again in 15 minutes, or reset your PIN."
LOGIN_LOCKED_DETAIL = (
    "Too many failed sign-in attempts. Try again in 15 minutes, or reset your password."
)

BORROWER_ROLES = frozenset({Role.BORROWER.value})
_RATE_WINDOW = timedelta(hours=1)


MAX_REFERRALS_SHOWN = 200


def new_secret() -> str:
    """32 random bytes, URL-safe base64 (43 characters of [A-Za-z0-9_-])."""
    return secrets.token_urlsafe(32)


def new_email_code() -> str:
    """Six random digits from the `secrets` CSPRNG, e.g. "042917"."""
    return f"{secrets.randbelow(1_000_000):06d}"


def needs_email_code(account: Account) -> bool:
    """Sign-up is unfinished: the email is unproven, or proven but no password was chosen."""
    return not account.is_staff and (not account.email_verified or account.password_hash is None)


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
        phone: PhoneTokenVerifier | None = None,
        new_id: Callable[[], UUID] = uuid4,
    ) -> None:
        self._uow_factory = uow_factory
        self._clock = clock
        self._hasher = hasher
        self._email = email
        self._settings = settings
        self._google = google
        self._phone = phone
        self._new_id = new_id
        # Same store and clock, so the HTTP layer reaches it through this service.
        self.payment_methods = PaymentMethodService(uow_factory=uow_factory, clock=clock)
        # Verified against when the email is unknown, so timing does not reveal accounts.
        self._dummy_hash = hasher.hash(new_secret())

    # --- Email and password --------------------------------------------------------------

    def signup(self, email: str) -> None:
        """Step 1 of 3: always 'verification sent'; emails a 6-digit code (and a link).

        No password yet: it is chosen only after the code proves the address
        (`set_first_password`). A verified address that already has a password gets a 'you
        have an account' email instead.
        """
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
                        invite_code=self._next_invite_code(uow),
                    )
                    uow.accounts.add(account)
                    outgoing = self._stage_verification(uow, account, now)
                    uow.accounts.update(account)
                elif needs_email_code(existing):
                    # Unverified, or verified but never given a password (sign-up abandoned
                    # before step 3, or a Google account): a fresh code. A password already on
                    # an unverified account is never changed here.
                    outgoing = self._stage_verification(uow, existing, now)
                    uow.accounts.update(existing)
                else:
                    outgoing = self._stage_notice(uow, address, now)
                uow.commit()
        except Conflict:
            return  # a concurrent sign-up for the same address won; same answer either way
        if outgoing is not None:
            outgoing()

    def resend_verification(self, email: str) -> None:
        """Always accepted. A fresh code (the old one stops working) for an unfinished sign-up.

        At most one per minute per account and 3 emails an hour per address.
        """
        try:
            address = normalise_email(email)
        except InvalidAccount:
            return
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = uow.accounts.get_by_email(address)
            if (
                account is None
                or not needs_email_code(account)
                or (account.email_code is not None and not account.email_code.may_resend(now))
                or not self._may_email(uow, address, now)
            ):
                return
            outgoing = self._stage_verification(uow, account, now)
            uow.accounts.update(account)
            uow.commit()
        outgoing()

    def verify_email_code(self, email: str, code: str) -> SessionView:
        """Step 2 of 3: the emailed code proves the address and signs the borrower in."""
        try:
            address = normalise_email(email)
        except InvalidAccount:
            raise InvalidOrExpiredCode(INVALID_CODE_DETAIL) from None
        if not isinstance(code, str) or not EMAIL_CODE.fullmatch(code):
            raise InvalidOrExpiredCode(INVALID_CODE_DETAIL)
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = uow.accounts.get_by_email(address)
            if account is None or account.is_staff or account.email_code is None:
                raise InvalidOrExpiredCode(INVALID_CODE_DETAIL)
            matched = account.redeem_email_code(email_code_digest(account.id, code), now)
            uow.accounts.update(account)
            if not matched:
                uow.commit()  # the wrong guess counts even though the request fails
                raise InvalidOrExpiredCode(INVALID_CODE_DETAIL)
            if not account.active:
                raise AccountDisabled("this account has been deactivated")
            uow.tokens.revoke_unused(account.id, now)  # the emailed link is spent too
            session = start_session(uow, account, now)
            uow.commit()
        return session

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
            account.verify_email()  # also retires the emailed code
            uow.accounts.update(account)
            session = start_session(uow, account, now)
            uow.commit()
        return session

    def set_first_password(self, actor: Actor, password: str) -> MeView:
        """Step 3 of 3: a signed-in account without a password (email code or Google) sets one."""
        check_password_policy(password)
        with self._uow_factory() as uow:
            account = self._load_account(uow, actor)
            if account.password_hash is not None:
                raise PasswordAlreadySetError("this account already has a password")
            try:
                account.set_first_password(self._hasher.hash(password))
            except PasswordAlreadySet as error:
                raise PasswordAlreadySetError(str(error)) from None
            uow.accounts.update(account)
            status = identity_status(uow, account.id)
            avatar = avatar_version(uow, account.id)
            uow.commit()
        return MeView.of_account(account, status, avatar)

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
            if account.password_locked(now):
                self._hasher.verify(self._dummy_hash, password)
                raise LoginLocked(LOGIN_LOCKED_DETAIL)
            if not self._hasher.verify(account.password_hash, password):
                account.record_password_failure(now)
                uow.accounts.update(account)
                uow.commit()
                if account.password_locked(now):
                    raise LoginLocked(LOGIN_LOCKED_DETAIL)
                raise InvalidCredentials("email or password is incorrect")
            # Only after the password is proven, so this cannot be used to probe addresses.
            if not account.active:
                raise AccountDisabled("this account has been deactivated")
            if not account.email_verified:
                raise EmailNotVerified("confirm your email address before signing in")
            needs_update = (
                account.password_failures > 0 or account.password_locked_until is not None
            )
            account.record_password_success()
            if self._hasher.needs_rehash(account.password_hash):
                account.password_hash = self._hasher.hash(password)
                needs_update = True
            if needs_update:
                uow.accounts.update(account)
            session = start_session(uow, account, now)
            uow.commit()
        return session

    # --- Phone number and PIN -------------------------------------------------------------

    def _proven_phone(self, id_token: str) -> str:
        if self._phone is None:
            raise PhoneNotConfigured("SMS verification is not configured on this server")
        try:
            return normalise_login_phone(self._phone.verify(id_token).phone_number)
        except InvalidAccount:
            raise InvalidPhoneToken("use a Uganda mobile number") from None

    def phone_status(self, id_token: str) -> PhoneStatusView:
        """Whether the holder of this SMS proof enters a PIN or creates one."""
        phone = self._proven_phone(id_token)
        with self._uow_factory() as uow:
            account = uow.accounts.get_by_login_phone(phone)
            return PhoneStatusView(pin_set=account is not None and account.pin_hash is not None)

    def phone_sign_in(
        self,
        id_token: str,
        pin: str,
        referral_code: str | None = None,
        marketing_opt_in: bool = False,
    ) -> SessionView:
        """SMS proof plus PIN signs in. A new number chooses its PIN here and gets an account.

        A referral code and marketing choice are kept only on a new account.
        """
        phone = self._proven_phone(id_token)
        code = None if referral_code is None else normalise_referral_code(referral_code)
        now = self._clock.now()
        try:
            return self._open_phone_session(phone, pin, code, marketing_opt_in, now)
        except Conflict:  # a concurrent first sign-in for this number won; it exists now
            return self._open_phone_session(phone, pin, code, marketing_opt_in, now)

    def _open_phone_session(
        self,
        phone: str,
        pin: str,
        referral_code: str | None,
        marketing_opt_in: bool,
        now: datetime,
    ) -> SessionView:
        with self._uow_factory() as uow:
            account = uow.accounts.get_by_login_phone(phone)
            if account is None:
                check_pin_policy(pin)
                referrer: Account | None = None
                if referral_code is not None:
                    referrer = uow.accounts.get_by_invite_code(referral_code)
                    if (
                        referrer is None
                        or not referrer.active
                        or BORROWER_ROLE not in referrer.roles
                    ):
                        raise InvalidReferralCode(
                            "That invite code is not recognised. Check it or leave it blank."
                        )
                account = Account.register_with_phone(
                    id=self._new_id(),
                    phone=phone,
                    pin_hash=self._hasher.hash(pin),
                    at=now,
                    invite_code=self._next_invite_code(uow),
                    referral_code=None if referrer is None else referrer.invite_code,
                    marketing_opt_in=marketing_opt_in,
                )
                uow.accounts.add(account)
                if referrer is not None and referrer.id != account.id:
                    uow.outbox.append(
                        [
                            ReferralJoined(
                                occurred_at=now,
                                referrer_id=str(referrer.id),
                                friend_id=str(account.id),
                            )
                        ]
                    )
            else:
                self._check_pin(uow, account, pin, now)
            session = start_session(uow, account, now)
            uow.commit()
        return session

    @staticmethod
    def _next_invite_code(uow: UnitOfWork) -> str:
        """Issue a unique opaque borrower invite code like `LW-7K4M9P`."""
        for _ in range(10):
            candidate = generate_invite_code()
            if uow.accounts.get_by_invite_code(candidate) is None:
                return candidate
        raise Conflict("could not allocate a unique invite code")

    def _check_pin(self, uow: UnitOfWork, account: Account, pin: str, now: datetime) -> None:
        """Pass, or raise; a wrong PIN is committed so that it counts."""
        if account.pin_locked(now):
            raise PinLocked(PIN_LOCKED_DETAIL)
        if account.pin_hash is None:
            check_pin_policy(pin)
            account.change_pin(self._hasher.hash(pin))
        elif not self._hasher.verify(account.pin_hash, pin):
            account.record_pin_failure(now)
            uow.accounts.update(account)
            uow.commit()
            if account.pin_locked(now):
                raise PinLocked(PIN_LOCKED_DETAIL)
            raise InvalidPin("That PIN is incorrect.")
        else:
            account.record_pin_success()
            if self._hasher.needs_rehash(account.pin_hash):
                account.pin_hash = self._hasher.hash(pin)
        if not account.active:
            raise AccountDisabled("this account has been deactivated")
        uow.accounts.update(account)

    def save_credit_profile(self, actor: Actor, answers: Mapping[str, object]) -> MeView:
        """Store the borrower's questionnaire answers for staff to read."""
        if not actor.has(Role.BORROWER):
            raise AccountRequired("the credit profile is for borrower accounts")
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = self._load_account(uow, actor)
            account.credit_profile = parse_credit_profile(
                answers, (account.login_phone, account.mobile_money_number)
            )
            uow.accounts.update(account)
            uow.audit.append(AuditEntry(now, actor.id, "credit_profile_saved", account.id))
            status = identity_status(uow, account.id)
            avatar = avatar_version(uow, account.id)
            uow.commit()
        return MeView.of_account(account, status, avatar)

    def set_marketing(self, actor: Actor, subscribed: bool) -> MeView:
        """A borrower subscribes to or leaves marketing messages."""
        if not actor.has(Role.BORROWER):
            raise AccountRequired("marketing preferences are for borrower accounts")
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = self._load_account(uow, actor)
            account.set_marketing(
                subscribed, notice_version=self._settings.notice_versions["marketing"], at=now
            )
            uow.accounts.update(account)
            action = "marketing_subscribed" if subscribed else "marketing_unsubscribed"
            uow.audit.append(AuditEntry(now, actor.id, action, account.id))
            status = identity_status(uow, account.id)
            avatar = avatar_version(uow, account.id)
            uow.commit()
        return MeView.of_account(account, status, avatar)

    def my_referrals(self, actor: Actor) -> ReferralsView:
        """Friends who signed up with this borrower's server-generated invite code.

        Tracking only: nothing here pays or promises a reward.
        """
        if not actor.has(Role.BORROWER):
            raise AccountRequired("invites are for borrower accounts")
        with self._uow_factory() as uow:
            account = self._load_account(uow, actor)
            if account.invite_code is None:
                return ReferralsView(invite_code=None, signed_up=0, verified=0, friends=[])
            friends = [
                ReferralView(
                    phone=mask_phone(friend.login_phone),
                    joined_at=friend.created_at,
                    stage=(
                        "verified"
                        if identity_status(uow, friend.id) is IdentityStatus.VERIFIED
                        else "signed_up"
                    ),
                )
                for friend in uow.accounts.list_referred(
                    (account.invite_code,), MAX_REFERRALS_SHOWN
                )
                if friend.id != account.id and friend.login_phone is not None
            ]
        return ReferralsView(
            invite_code=account.invite_code,
            signed_up=len(friends),
            verified=sum(friend.stage == "verified" for friend in friends),
            friends=friends,
        )

    def change_pin(self, actor: Actor, current_pin: str, new_pin: str) -> None:
        """A signed-in borrower replaces their PIN by giving the current one."""
        check_pin_policy(new_pin)
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = self._load_account(uow, actor)
            if account.login_phone is None or account.pin_hash is None:
                raise AccountRequired("this account signs in without a PIN")
            self._check_pin(uow, account, current_pin, now)
            account.change_pin(self._hasher.hash(new_pin))
            uow.accounts.update(account)
            uow.audit.append(AuditEntry(now, actor.id, "pin_changed", account.id))
            uow.commit()

    def reset_pin(self, id_token: str, pin: str, nin: str | None) -> SessionView:
        """SMS proof, plus the National ID number once one is on file, sets a new PIN.

        The ID number guards against a recycled SIM: the new holder of a number gets the SMS
        code but does not know the previous holder's ID. Signs out every device.
        """
        phone = self._proven_phone(id_token)
        check_pin_policy(pin)
        pin_hash = self._hasher.hash(pin)
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = uow.accounts.get_by_login_phone(phone)
            if account is None:
                raise PhoneNotRegistered("this number has no account yet")
            if not account.active:
                raise AccountDisabled("this account has been deactivated")
            verification = uow.verifications.get(account.id)
            if (
                verification is not None
                and verification.details is not None
                and (nin is None or nin.strip().upper() != verification.details.nin)
            ):
                raise IdentityMismatch("that National ID number does not match this account")
            account.change_pin(pin_hash)
            uow.accounts.update(account)
            uow.sessions.revoke_all(account.id, now)
            uow.audit.append(AuditEntry(now, str(account.id), "pin_reset", account.id))
            session = start_session(uow, account, now)
            uow.commit()
        return session

    # --- Password recovery ---------------------------------------------------------------

    def forgot_password(self, email: str) -> None:
        """Always accepted. Emails a 6-digit recovery code to an active, verified account.

        Borrowers and staff alike. Never reveals whether the account exists; a request within a
        minute of the last code (of either purpose), or over the hourly email budget, is
        silently dropped. The recovery code replaces any outstanding sign-up code.
        """
        try:
            address = normalise_email(email)
        except InvalidAccount:
            return
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = uow.accounts.get_by_email(address)
            if (
                account is None
                or not account.active
                or not account.email_verified
                or (account.email_code is not None and not account.email_code.may_resend(now))
                or not self._may_email(uow, address, now)
            ):
                return
            code = new_email_code()
            account.issue_email_code(
                email_code_digest(account.id, code), now, CodePurpose.RESET_PASSWORD
            )
            uow.accounts.update(account)
            uow.email_log.add(account.email_address, now)
            uow.commit()
        body = (
            f"Your LendWise password reset code is {code}\n\n"
            "Enter it on the password reset page to choose a new password. "
            "It expires in 15 minutes.\n\n"
            "If you did not ask to reset your password, ignore this email: "
            "your password stays the same."
        )
        self._sender(
            account.email_address, f"Your password reset code: {code}", body, kind="password_reset"
        )()

    def verify_reset_code(self, email: str, code: str) -> ResetCodeView:
        """Trade a recovery code for a single-use reset token valid for 15 minutes."""
        try:
            address = normalise_email(email)
        except InvalidAccount:
            raise InvalidOrExpiredCode(INVALID_CODE_DETAIL) from None
        if not isinstance(code, str) or not EMAIL_CODE.fullmatch(code):
            raise InvalidOrExpiredCode(INVALID_CODE_DETAIL)
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = uow.accounts.get_by_email(address)
            if account is None or account.email_code is None:
                raise InvalidOrExpiredCode(INVALID_CODE_DETAIL)
            matched = account.redeem_email_code(
                email_code_digest(account.id, code), now, CodePurpose.RESET_PASSWORD
            )
            uow.accounts.update(account)
            if not matched or not account.active:
                uow.commit()  # the wrong guess counts even though the request fails
                raise InvalidOrExpiredCode(INVALID_CODE_DETAIL)
            secret = new_secret()
            token = VerificationToken.issue(
                digest(secret), account.id, now, TokenPurpose.RESET_PASSWORD
            )
            uow.tokens.revoke_unused(account.id, now)  # an earlier reset token stops working
            uow.tokens.add(token)
            uow.commit()
        return ResetCodeView(reset_token=secret, expires_at=token.expires_at.isoformat())

    def reset_password(self, reset_token: str, password: str) -> SessionView:
        """Set a new password, sign out every device, and sign the caller in afresh."""
        check_password_policy(password)
        now = self._clock.now()
        with self._uow_factory() as uow:
            record = uow.tokens.get(digest(reset_token))
            if record is None or not record.usable(now, TokenPurpose.RESET_PASSWORD):
                raise InvalidOrExpiredToken(INVALID_RESET_TOKEN_DETAIL)
            account = uow.accounts.get(record.account_id)
            if account is None or not account.active:
                raise InvalidOrExpiredToken(INVALID_RESET_TOKEN_DETAIL)
            if not uow.tokens.mark_used(record.token_hash, now):
                raise InvalidOrExpiredToken(INVALID_RESET_TOKEN_DETAIL)
            account.reset_password(self._hasher.hash(password))
            uow.accounts.update(account)
            uow.tokens.revoke_unused(account.id, now)
            uow.sessions.revoke_all(account.id, now)
            if account.is_staff:
                uow.audit.append(
                    AuditEntry(now, str(account.id), "staff.password_reset", account.id)
                )
            session = start_session(uow, account, now)
            uow.commit()
        body = (
            "The password for your LendWise account was just changed, and every device that "
            "was signed in has been signed out.\n\n"
            "If you did not do this, reset your password again right away and contact support."
        )
        self._sender(
            account.email_address, "Your password was changed", body, kind="password_changed"
        )()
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
                        invite_code=self._next_invite_code(uow),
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
            return MeView.of_account(
                account, identity_status(uow, account.id), avatar_version(uow, account.id)
            )

    def rename_staff(self, actor: Actor, full_name: str) -> MeView:
        """A staff member changes the name shown to colleagues and in the audit trail."""
        name = check_full_name(full_name)
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = self._load_staff(uow, actor)
            account.display_name = name
            uow.accounts.update(account)
            uow.audit.append(
                AuditEntry(now, str(account.id), "staff.renamed", account.id, {"name": name})
            )
            status = identity_status(uow, account.id)
            avatar = avatar_version(uow, account.id)
            uow.commit()
        return MeView.of_account(account, status, avatar)

    def change_staff_password(
        self, actor: Actor, current_password: str, new_password: str
    ) -> SessionView:
        """A signed-in staff member replaces their password after proving the current one.

        Every other session is signed out; the caller gets a fresh session.
        """
        check_password_policy(new_password)
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = self._load_staff(uow, actor)
            if account.password_hash is None or not self._hasher.verify(
                account.password_hash, current_password
            ):
                raise WrongCurrentPassword("the current password is incorrect")
            if self._hasher.verify(account.password_hash, new_password):
                raise InvalidAccount("choose a password different from the current one")
            account.reset_password(self._hasher.hash(new_password))
            uow.accounts.update(account)
            uow.tokens.revoke_unused(account.id, now)
            uow.sessions.revoke_all(account.id, now)
            uow.audit.append(AuditEntry(now, str(account.id), "staff.password_changed", account.id))
            session = start_session(uow, account, now)
            uow.commit()
        body = (
            "The password for your LendWise staff account was just changed, and every other "
            "device that was signed in has been signed out.\n\n"
            "If you did not do this, contact an administrator right away."
        )
        self._sender(
            account.email_address, "Your password was changed", body, kind="staff_password_changed"
        )()
        return session

    @staticmethod
    def _load_staff(uow: UnitOfWork, actor: Actor) -> Account:
        try:
            account = uow.accounts.get(UUID(actor.id))
        except ValueError:
            account = None
        if account is None or not account.is_staff or not account.active:
            raise AccountRequired("sign in with a staff account first")
        return account

    def complete_onboarding(
        self,
        actor: Actor,
        *,
        full_name: str,
        mobile_money_number: str,
        consents: dict[str, bool],
        profile: Mapping[str, object],
    ) -> MeView:
        if not actor.has(Role.BORROWER):
            raise AccountRequired("onboarding is for borrower accounts")
        borrower_profile = BorrowerProfile.parse(profile)
        districts = self._settings.districts
        if districts and borrower_profile.district not in districts:
            raise UnknownDistrict("Choose your district from the list.", field="profile.district")
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = self._load_account(uow, actor)
            verification = uow.verifications.get(account.id)
            status = IdentityStatus.NOT_STARTED if verification is None else verification.status
            details = None if verification is None else verification.details
            gender = borrower_profile.gender
            if (
                details is not None
                and gender is not None
                and not nin_matches_gender(details.nin, gender.value)
            ):
                raise NinGenderMismatch(NIN_GENDER_MISMATCH, field="profile.gender")
            try:
                changed = account.complete_onboarding(
                    full_name=full_name,
                    mobile_money_number=mobile_money_number,
                    consents=consents,
                    notice_versions=dict(self._settings.notice_versions),
                    profile=borrower_profile,
                    at=now,
                    identity_locked=status in SUBMITTED,
                )
            except ProfileLocked as error:
                raise ProfileLockedError(str(error)) from None
            except PayoutNumberMismatch as error:
                raise PayoutNumberMismatchError(str(error), field=error.field) from None
            uow.accounts.update(account)
            if changed:
                uow.audit.append(
                    AuditEntry(
                        now,
                        actor.id,
                        "onboarding_changed",
                        account.id,
                        {"fields": ",".join(changed)},
                    )
                )
            avatar = avatar_version(uow, account.id)
            uow.commit()
        return MeView.of_account(account, status, avatar)

    def phone_verification(self, actor: Actor) -> PhoneVerificationView:
        if not actor.has(Role.BORROWER):
            raise AccountRequired("phone verification is for borrower accounts")
        with self._uow_factory() as uow:
            account = self._load_account(uow, actor)
            return PhoneVerificationView(account.phone_verified_number, account.phone_verified_at)

    def verify_phone(self, actor: Actor, id_token: str) -> PhoneVerificationView:
        if not actor.has(Role.BORROWER):
            raise AccountRequired("phone verification is for borrower accounts")
        if self._phone is None:
            raise PhoneNotConfigured("SMS verification is not configured on this server")
        identity = self._phone.verify(id_token)
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = self._load_account(uow, actor)
            account.verify_phone(identity.phone_number, at=now)
            uow.accounts.update(account)
            uow.audit.append(
                AuditEntry(
                    occurred_at=now,
                    actor_id=actor.id,
                    action="phone_verified",
                    account_id=account.id,
                )
            )
            uow.commit()
        return PhoneVerificationView(account.phone_verified_number, now)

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
        """Issue a new code and link, replacing earlier ones. The caller then stores the account."""
        code = new_email_code()
        account.issue_email_code(email_code_digest(account.id, code), now)
        secret = new_secret()
        link = f"{self._settings.borrower_portal_url}/verify-email?token={secret}"

        uow.tokens.revoke_unused(account.id, now)
        uow.tokens.add(VerificationToken.issue(digest(secret), account.id, now))
        uow.email_log.add(account.email_address, now)
        body = (
            f"Your LendWise verification code is {code}\n\n"
            "Enter it on the sign-up page to confirm your email address. "
            "It expires in 15 minutes.\n\n"
            f"Or open this link to confirm instead:\n{link}\n\n"
            "The link works once and expires in 24 hours. "
            "If you did not create an account, ignore this email and no account will be activated."
        )
        return self._sender(
            account.email_address, f"Your verification code: {code}", body, kind="verification"
        )

    def _stage_notice(self, uow: UnitOfWork, address: str, now: datetime) -> Callable[[], None]:
        uow.email_log.add(address, now)
        body = (
            "Someone tried to create an account with this email address, but you already have "
            f"one. Sign in at {self._settings.borrower_portal_url}/signin.\n\n"
            "If this was not you, you can ignore this email."
        )
        return self._sender(address, "You already have an account", body, kind="existing_account")

    def _sender(self, to: str, subject: str, body: str, *, kind: str) -> Callable[[], None]:
        def send() -> None:
            # After commit; a failed send never changes the answer the caller sees.
            try:
                self._email.send(to=to, subject=subject, body=body)
            except Exception:
                logger.exception("could not send %s email", kind)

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
        me=MeView.of_account(
            account, identity_status(uow, account.id), avatar_version(uow, account.id)
        ),
    )


def identity_status(uow: UnitOfWork, account_id: UUID) -> IdentityStatus:
    verification = uow.verifications.get(account_id)
    return IdentityStatus.NOT_STARTED if verification is None else verification.status


def avatar_version(uow: UnitOfWork, account_id: UUID) -> int | None:
    avatar = uow.avatars.get(account_id)
    return None if avatar is None else avatar.version


def actor_of(account: Account) -> Actor:
    return Actor(
        id=str(account.id),
        roles=frozenset(Role(role) for role in account.roles),
        email=account.email,
        email_verified=account.email_verified,
        display_name=account.display_name,
    )
