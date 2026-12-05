"""Staff administration: invites, roles, deactivation, and accepting an invite.

Contract: docs/api/mvp-contract.md "Staff accounts and admin sign-in". There is no public staff
sign-up: an admin (or the `create-staff` CLI) invites a person, who sets a password through a
single-use, 72-hour link and is signed in. Every change is written to the audit log in the same
transaction.
"""

from __future__ import annotations

import base64
import binascii
import logging
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID, uuid4

from lending.identity.application.errors import (
    AccountDisabled,
    EmailInUse,
    InvalidOrExpiredToken,
    SelfLockout,
)
from lending.identity.application.ports import (
    AuditEntry,
    EmailSender,
    PasswordHasher,
    StaffPosition,
    UnitOfWork,
)
from lending.identity.application.service import new_secret, start_session
from lending.identity.application.settings import StaffSettings
from lending.identity.application.staff_views import StaffInvite, StaffMemberView, StaffPage
from lending.identity.application.views import SessionView
from lending.identity.domain.account import (
    ADMIN_ROLE,
    Account,
    TokenPurpose,
    VerificationToken,
    check_password_policy,
    check_staff_roles,
    digest,
    normalise_email,
)
from lending.shared.application.errors import (
    Conflict,
    IdempotencyConflict,
    InvalidRequest,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.ports import Clock, IdempotencyRecord, fingerprint
from lending.shared.application.security import Actor, Role, require_role

logger = logging.getLogger(__name__)

STAFF_READER_ROLES = (Role.ADMIN, Role.AUDITOR)
MAX_LIMIT = 100
CLI_ACTOR = "cli"


@dataclass(frozen=True, slots=True)
class CreateStaff:
    idempotency_key: str
    email: str
    full_name: str
    roles: tuple[str, ...]

    def fingerprint(self) -> str:
        return fingerprint(
            {"email": self.email, "full_name": self.full_name, "roles": sorted(self.roles)}
        )


def encode_cursor(position: StaffPosition) -> str:
    raw = f"{position.created_at.isoformat()}|{position.account_id}"
    return base64.urlsafe_b64encode(raw.encode()).decode()


def decode_cursor(cursor: str) -> StaffPosition:
    try:
        raw = base64.urlsafe_b64decode(cursor.encode("ascii")).decode()
        at, account_id = raw.split("|")
        created_at = datetime.fromisoformat(at)
        if created_at.utcoffset() is None:
            raise ValueError("naive timestamp")
        return StaffPosition(created_at, UUID(account_id))
    except (ValueError, UnicodeError, binascii.Error):
        raise InvalidRequest("invalid pagination cursor") from None


def _joined(roles: frozenset[str]) -> str:
    return ",".join(sorted(roles))


class StaffService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        clock: Clock,
        hasher: PasswordHasher,
        email: EmailSender,
        settings: StaffSettings,
        new_id: Callable[[], UUID] = uuid4,
    ) -> None:
        self._uow_factory = uow_factory
        self._clock = clock
        self._hasher = hasher
        self._email = email
        self._settings = settings
        self._new_id = new_id

    # --- Admin -----------------------------------------------------------------------------

    def create(self, actor: Actor, command: CreateStaff) -> StaffMemberView:
        """Invite a staff member. An address that already has an account -> `email_in_use`."""
        require_role(actor, Role.ADMIN)
        scope, key, print_ = (
            f"staff.create:{actor.id}",
            command.idempotency_key,
            command.fingerprint(),
        )

        def attempt() -> tuple[StaffMemberView, Callable[[], None] | None]:
            with self._uow_factory() as uow:
                replay = self._replay(uow, scope, key, print_)
                if replay is not None:
                    return replay, None
                account, link = self._invite(
                    uow, actor.id, command.email, command.full_name, command.roles
                )
                view = StaffMemberView.of(account)
                uow.idempotency.put(scope, key, IdempotencyRecord(print_, view.id, view.to_json()))
                uow.commit()
            return view, self._invite_email(account, link)

        try:
            view, send = attempt()
        except (IdempotencyConflict, EmailInUse):
            raise
        except Conflict:
            # A concurrent request may have claimed the key (or the address) first.
            with self._uow_factory() as uow:
                replay = self._replay(uow, scope, key, print_)
            if replay is None:
                raise EmailInUse("an account with this email already exists") from None
            return replay
        if send is not None:
            send()
        return view

    def invite_from_cli(self, *, email: str, full_name: str, roles: Sequence[str]) -> StaffInvite:
        """`create-staff`: invite, or give an existing staff member a fresh set-password link.

        The fresh link is the recovery path for an expired invite or a lost admin password; it
        never changes roles. A borrower's address is refused (`email_in_use`).
        """
        address = normalise_email(email)
        wanted = check_staff_roles(roles)
        now = self._clock.now()
        with self._uow_factory() as uow:
            existing = uow.accounts.get_by_email(address)
            if existing is None:
                account, link = self._invite(uow, CLI_ACTOR, address, full_name, tuple(wanted))
                reissued = False
            else:
                if not existing.is_staff:
                    raise EmailInUse("this email belongs to a borrower account")
                if not existing.active:
                    raise AccountDisabled("this staff account is deactivated")
                account, reissued = existing, True
                link = self._issue_link(uow, account, now)
                uow.audit.append(AuditEntry(now, CLI_ACTOR, "staff.invite_reissued", account.id))
            uow.commit()
        self._invite_email(account, link)()
        return StaffInvite(StaffMemberView.of(account), link, reissued)

    def list_staff(self, actor: Actor, *, cursor: str | None, limit: int) -> StaffPage:
        if not any(actor.has(role) for role in STAFF_READER_ROLES):
            raise PermissionDenied("requires one of the roles ['admin', 'auditor']")
        if isinstance(limit, bool) or not 1 <= limit <= MAX_LIMIT:
            raise InvalidRequest(f"limit must be between 1 and {MAX_LIMIT}")
        after = None if cursor is None else decode_cursor(cursor)
        with self._uow_factory() as uow:
            rows = uow.accounts.list_staff(after, limit + 1)
        page = rows[:limit]
        next_cursor = None
        if len(rows) > limit:
            next_cursor = encode_cursor(StaffPosition(page[-1].created_at, page[-1].id))
        return StaffPage(items=tuple(StaffMemberView.of(a) for a in page), next_cursor=next_cursor)

    def update(
        self,
        actor: Actor,
        staff_id: str,
        *,
        roles: Sequence[str] | None = None,
        active: bool | None = None,
    ) -> StaffMemberView:
        """Change roles and/or activation. Deactivating revokes every session at once."""
        require_role(actor, Role.ADMIN)
        try:
            key = UUID(staff_id)
        except ValueError:
            raise NotFound(f"staff member {staff_id} not found") from None
        wanted = None if roles is None else check_staff_roles(roles)
        if actor.id == str(key):
            if wanted is not None and ADMIN_ROLE not in wanted:
                raise SelfLockout("you cannot remove your own admin role")
            if active is False:
                raise SelfLockout("you cannot deactivate yourself")
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = uow.accounts.get(key)
            if account is None or not account.is_staff:
                raise NotFound(f"staff member {staff_id} not found")
            changed = False
            if wanted is not None and wanted != account.roles:
                before = account.roles
                account.change_staff_roles(wanted)
                uow.audit.append(
                    AuditEntry(
                        now,
                        actor.id,
                        "staff.roles_changed",
                        key,
                        {"from": _joined(before), "to": _joined(wanted)},
                    )
                )
                changed = True
            if active is False and account.active:
                account.deactivate()
                revoked = uow.sessions.revoke_all(key, now)
                uow.tokens.revoke_unused(key, now)  # a pending invite dies with the account
                uow.audit.append(
                    AuditEntry(
                        now, actor.id, "staff.deactivated", key, {"sessions_revoked": str(revoked)}
                    )
                )
                changed = True
            elif active is True and not account.active:
                account.reactivate()
                uow.audit.append(AuditEntry(now, actor.id, "staff.reactivated", key))
                changed = True
            if changed:
                uow.accounts.update(account)
                uow.commit()
        return StaffMemberView.of(account)

    # --- Invitee ---------------------------------------------------------------------------

    def set_password(self, token: str, password: str) -> SessionView:
        """Redeem an invite link: set the password, mark the email verified, sign in.

        Setting a password again (a fresh CLI link) signs out every other session.
        """
        check_password_policy(password)
        now = self._clock.now()
        with self._uow_factory() as uow:
            record = uow.tokens.get(digest(token))
            if record is None or not record.usable(now, TokenPurpose.SET_PASSWORD):
                raise InvalidOrExpiredToken("this link is invalid, used or expired")
            if not uow.tokens.mark_used(record.token_hash, now):
                raise InvalidOrExpiredToken("this link is invalid, used or expired")
            account = uow.accounts.get(record.account_id)
            if account is None or not account.is_staff:
                raise InvalidOrExpiredToken("this link is invalid, used or expired")
            if not account.active:
                raise AccountDisabled("this account has been deactivated")
            had_password = account.password_hash is not None
            account.set_password(self._hasher.hash(password), now)
            uow.accounts.update(account)
            if had_password:
                uow.sessions.revoke_all(account.id, now)
            uow.audit.append(AuditEntry(now, str(account.id), "staff.password_set", account.id))
            session = start_session(uow, account, now)
            uow.commit()
        return session

    # --- Internals -------------------------------------------------------------------------

    def _invite(
        self,
        uow: UnitOfWork,
        actor_id: str,
        email: str,
        full_name: str,
        roles: Sequence[str],
    ) -> tuple[Account, str]:
        now = self._clock.now()
        account = Account.invite_staff(
            id=self._new_id(),
            email=email,
            full_name=full_name,
            roles=frozenset(roles),
            at=now,
        )
        if uow.accounts.get_by_email(account.email_address) is not None:
            raise EmailInUse("an account with this email already exists")
        uow.accounts.add(account)
        link = self._issue_link(uow, account, now)
        uow.audit.append(
            AuditEntry(
                now, actor_id, "staff.invited", account.id, {"roles": _joined(account.roles)}
            )
        )
        return account, link

    def _issue_link(self, uow: UnitOfWork, account: Account, now: datetime) -> str:
        secret = new_secret()
        uow.tokens.revoke_unused(account.id, now)
        uow.tokens.add(
            VerificationToken.issue(digest(secret), account.id, now, TokenPurpose.SET_PASSWORD)
        )
        return f"{self._settings.admin_portal_url}/set-password?token={secret}"

    def _invite_email(self, account: Account, link: str) -> Callable[[], None]:
        body = (
            f"Hello {account.display_name or account.email},\n\n"
            "You have been invited to the LendWise staff portal. "
            "Set your password to activate your account:\n\n"
            f"{link}\n\n"
            "The link works once and expires in 72 hours. "
            "If you did not expect this, ignore this email."
        )

        def send() -> None:
            # After commit; a failed send never undoes the invite (the CLI prints the link too).
            try:
                self._email.send(
                    to=account.email_address, subject="Your LendWise staff account", body=body
                )
            except Exception:
                logger.exception("could not send staff invite email")

        return send

    @staticmethod
    def _replay(uow: UnitOfWork, scope: str, key: str, print_: str) -> StaffMemberView | None:
        record = uow.idempotency.get(scope, key)
        if record is None:
            return None
        if record.fingerprint != print_:
            raise IdempotencyConflict("idempotency key was already used for a different request")
        return StaffMemberView.from_json(record.response)
