"""In-memory identity storage for tests and local development.

A unit of work holds the store lock from `__enter__` to `__exit__` and works on copies, so it is
atomic and isolated (by serialising), and leaving without `commit()` changes nothing.
"""

from __future__ import annotations

import threading
from collections.abc import Collection, Sequence
from copy import deepcopy
from dataclasses import dataclass, field
from datetime import datetime
from types import TracebackType
from typing import Self
from uuid import UUID

from lending.identity.application.ports import (
    AuditEntry,
    AuditRecord,
    CustomerPosition,
    ReviewPosition,
    StaffPosition,
)
from lending.identity.domain.account import (
    BORROWER_ROLE,
    Account,
    Session,
    VerificationToken,
    with_used,
)
from lending.identity.domain.avatar import Avatar
from lending.identity.domain.customer_search import CustomerQuery
from lending.identity.domain.payment_methods import PaymentMethod
from lending.identity.domain.verification import (
    SUBMITTED,
    IdentityStatus,
    IdentityVerification,
)
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord
from lending.shared.domain.model import DomainEvent
from lending.shared.infrastructure.outbox_feed import InMemoryOutboxFeed


@dataclass
class _State:
    accounts: dict[UUID, Account] = field(default_factory=dict)
    tokens: dict[str, VerificationToken] = field(default_factory=dict)
    sessions: dict[str, Session] = field(default_factory=dict)
    email_log: list[tuple[str, datetime]] = field(default_factory=list)
    verifications: dict[UUID, IdentityVerification] = field(default_factory=dict)
    audit: list[AuditEntry] = field(default_factory=list)
    payment_methods: dict[UUID, PaymentMethod] = field(default_factory=dict)
    avatars: dict[UUID, Avatar] = field(default_factory=dict)
    idempotency: dict[tuple[str, str], IdempotencyRecord] = field(default_factory=dict)
    outbox: list[DomainEvent] = field(default_factory=list)


class InMemoryIdentityStore:
    def __init__(self) -> None:
        self.state = _State()
        self.lock = threading.RLock()

    def unit_of_work(self) -> InMemoryIdentityUnitOfWork:
        return InMemoryIdentityUnitOfWork(self)

    def outbox_feed(self) -> InMemoryOutboxFeed:
        """Read-only access to committed identity events, for other contexts (ADR 0012)."""
        return InMemoryOutboxFeed(lambda: self.state.outbox, self.lock)


class _Accounts:
    def __init__(self, uow: InMemoryIdentityUnitOfWork) -> None:
        self._uow = uow

    def get(self, account_id: UUID) -> Account | None:
        return self._uow.work.accounts.get(account_id)

    def get_by_email(self, email: str) -> Account | None:
        return next((a for a in self._uow.work.accounts.values() if a.email == email), None)

    def get_by_google_subject(self, subject: str) -> Account | None:
        accounts = self._uow.work.accounts.values()
        return next((a for a in accounts if a.google_subject == subject), None)

    def get_by_login_phone(self, phone: str) -> Account | None:
        accounts = self._uow.work.accounts.values()
        return next((a for a in accounts if a.login_phone == phone), None)

    def get_by_invite_code(self, invite_code: str) -> Account | None:
        accounts = self._uow.work.accounts.values()
        return next((a for a in accounts if a.invite_code == invite_code), None)

    def add(self, account: Account) -> None:
        if account.id in self._uow.work.accounts or (
            account.email is not None and self.get_by_email(account.email) is not None
        ):
            raise Conflict("account already exists")
        if account.login_phone and self.get_by_login_phone(account.login_phone):
            raise Conflict("phone number already registered")
        if account.invite_code and self.get_by_invite_code(account.invite_code):
            raise Conflict("invite code already in use")
        if account.google_subject and self.get_by_google_subject(account.google_subject):
            raise Conflict("google account already linked")
        self._uow.work.accounts[account.id] = account
        self._uow.changed.add(account.id)

    def update(self, account: Account) -> None:
        self._uow.work.accounts[account.id] = account
        self._uow.changed.add(account.id)

    def record_sign_in(self, account_id: UUID, at: datetime) -> None:
        account = self._uow.work.accounts.get(account_id)
        if account is not None:
            account.last_sign_in_at = at

    def list_referred(self, codes: Collection[str], limit: int) -> list[Account]:
        wanted = set(codes)
        found = [a for a in self._uow.work.accounts.values() if a.referral_code in wanted]
        return sorted(found, key=lambda a: (a.created_at, a.id), reverse=True)[:limit]

    def list_staff(self, after: StaffPosition | None, limit: int) -> list[Account]:
        rows = sorted(
            (
                (StaffPosition(a.created_at, a.id), a)
                for a in self._uow.work.accounts.values()
                if a.is_staff
            ),
            key=lambda pair: pair[0],
        )
        return [a for position, a in rows if after is None or position > after][:limit]

    def search_borrowers(
        self, query: str | None, before: CustomerPosition | None, limit: int
    ) -> list[Account]:
        wanted = CustomerQuery.parse(query)
        verifications = self._uow.work.verifications
        found = []
        for account in self._uow.work.accounts.values():
            if BORROWER_ROLE not in account.roles:
                continue
            position = CustomerPosition(account.created_at, account.id)
            if before is not None and not position < before:
                continue
            if wanted is not None:
                verification = verifications.get(account.id)
                details = None if verification is None else verification.details
                onboarding = account.onboarding
                if not wanted.matches(
                    name=account.display_name
                    or (None if onboarding is None else onboarding.full_name),
                    email=account.email,
                    phones=(
                        account.login_phone,
                        account.phone_verified_number,
                        account.mobile_money_number,
                    ),
                    nin=None if details is None else details.nin,
                ):
                    continue
            found.append((position, account))
        found.sort(key=lambda pair: pair[0], reverse=True)
        return [account for _, account in found[:limit]]


class _Tokens:
    def __init__(self, uow: InMemoryIdentityUnitOfWork) -> None:
        self._uow = uow

    def add(self, token: VerificationToken) -> None:
        self._uow.work.tokens[token.token_hash] = token

    def get(self, token_hash: str) -> VerificationToken | None:
        return self._uow.work.tokens.get(token_hash)

    def mark_used(self, token_hash: str, at: datetime) -> bool:
        token = self._uow.work.tokens.get(token_hash)
        if token is None or token.used_at is not None:
            return False
        self._uow.work.tokens[token_hash] = with_used(token, at)
        return True

    def revoke_unused(self, account_id: UUID, at: datetime) -> None:
        tokens = self._uow.work.tokens
        for key, token in list(tokens.items()):
            if token.account_id == account_id and token.used_at is None:
                tokens[key] = with_used(token, at)


class _Sessions:
    def __init__(self, uow: InMemoryIdentityUnitOfWork) -> None:
        self._uow = uow

    def add(self, session: Session) -> None:
        self._uow.work.sessions[session.token_hash] = session

    def get(self, token_hash: str) -> Session | None:
        return self._uow.work.sessions.get(token_hash)

    def update(self, session: Session) -> None:
        stored = self._uow.work.sessions.get(session.token_hash)
        if stored is not None and stored.revoked_at is not None and session.revoked_at is None:
            session.revoked_at = stored.revoked_at
        self._uow.work.sessions[session.token_hash] = session

    def revoke_all(self, account_id: UUID, at: datetime) -> int:
        revoked = 0
        for session in self._uow.work.sessions.values():
            if session.account_id == account_id and session.revoked_at is None:
                session.revoke(at)
                revoked += 1
        return revoked


class _EmailLog:
    def __init__(self, uow: InMemoryIdentityUnitOfWork) -> None:
        self._uow = uow

    def count_since(self, email: str, since: datetime) -> int:
        return sum(1 for to, at in self._uow.work.email_log if to == email and at > since)

    def add(self, email: str, at: datetime) -> None:
        self._uow.work.email_log.append((email, at))


class _Verifications:
    def __init__(self, uow: InMemoryIdentityUnitOfWork) -> None:
        self._uow = uow

    def get(self, account_id: UUID) -> IdentityVerification | None:
        return self._uow.work.verifications.get(account_id)

    def add(self, verification: IdentityVerification) -> None:
        if verification.account_id in self._uow.work.verifications:
            raise Conflict("identity verification already exists")
        self._uow.work.verifications[verification.account_id] = verification
        self._uow.changed_verifications.add(verification.account_id)

    def update(self, verification: IdentityVerification) -> None:
        self._uow.work.verifications[verification.account_id] = verification
        self._uow.changed_verifications.add(verification.account_id)

    def list_submitted(
        self, statuses: Sequence[IdentityStatus], after: ReviewPosition | None, limit: int
    ) -> list[IdentityVerification]:
        rows = sorted(
            (
                (ReviewPosition(v.submitted_at, v.account_id), v)
                for v in self._uow.work.verifications.values()
                if v.submitted_at is not None and v.status in statuses
            ),
            key=lambda pair: pair[0],
        )
        return [v for position, v in rows if after is None or position > after][:limit]

    def statuses(self, account_ids: Collection[UUID]) -> dict[UUID, IdentityStatus]:
        stored = self._uow.work.verifications
        return {i: stored[i].status for i in account_ids if i in stored}

    def holder_of(self, nin: str, card_number: str, *, excluding: UUID) -> UUID | None:
        for account_id, other in self._uow.work.verifications.items():
            details = other.details
            if account_id == excluding or details is None or other.status not in SUBMITTED:
                continue
            if details.nin.upper() == nin.upper() or details.card_number == card_number:
                return account_id
        return None


class _Audit:
    def __init__(self, uow: InMemoryIdentityUnitOfWork) -> None:
        self._uow = uow

    def append(self, entry: AuditEntry) -> None:
        self._uow.work.audit.append(entry)

    def for_account(self, account_id: UUID) -> list[AuditEntry]:
        return [e for e in self._uow.work.audit if e.account_id == account_id]

    def page(self, account_id: UUID | None, before: int | None, limit: int) -> list[AuditRecord]:
        records = [
            AuditRecord(position, entry)
            for position, entry in enumerate(self._uow.work.audit, start=1)
            if (account_id is None or entry.account_id == account_id)
            and (before is None or position < before)
        ]
        return records[::-1][:limit]

    def latest_by_action(self, action: str) -> list[AuditRecord]:
        latest: dict[UUID, AuditRecord] = {}
        for position, entry in enumerate(self._uow.work.audit, start=1):
            if entry.action == action:
                latest[entry.account_id] = AuditRecord(position, entry)
        return sorted(latest.values(), key=lambda r: r.id, reverse=True)


class _PaymentMethods:
    def __init__(self, uow: InMemoryIdentityUnitOfWork) -> None:
        self._uow = uow

    def for_account(self, account_id: UUID) -> list[PaymentMethod]:
        mine = (m for m in self._uow.work.payment_methods.values() if m.account_id == account_id)
        return sorted(mine, key=lambda m: (m.created_at, str(m.id)))

    def add(self, method: PaymentMethod) -> None:
        if method.id in self._uow.work.payment_methods or any(
            m.msisdn == method.msisdn for m in self.for_account(method.account_id)
        ):
            raise Conflict("payment method already exists")
        self._uow.work.payment_methods[method.id] = method

    def remove(self, account_id: UUID, method_id: UUID) -> bool:
        found = self._uow.work.payment_methods.get(method_id)
        if found is None or found.account_id != account_id:
            return False
        del self._uow.work.payment_methods[method_id]
        return True


class _Avatars:
    def __init__(self, uow: InMemoryIdentityUnitOfWork) -> None:
        self._uow = uow

    def get(self, account_id: UUID) -> Avatar | None:
        return self._uow.work.avatars.get(account_id)

    def save(self, avatar: Avatar) -> None:
        current = self._uow.work.avatars.get(avatar.account_id)
        expected = 0 if current is None else current.version
        if avatar.version != expected + 1:
            raise Conflict("the profile photo changed since it was read")
        if avatar.account_id not in self._uow.work.accounts:
            raise Conflict("no such account")
        self._uow.work.avatars[avatar.account_id] = avatar

    def remove(self, account_id: UUID) -> Avatar | None:
        return self._uow.work.avatars.pop(account_id, None)


class _Idempotency:
    def __init__(self, uow: InMemoryIdentityUnitOfWork) -> None:
        self._uow = uow

    def get(self, scope: str, key: str) -> IdempotencyRecord | None:
        return self._uow.work.idempotency.get((scope, key))

    def put(self, scope: str, key: str, record: IdempotencyRecord) -> None:
        if (scope, key) in self._uow.work.idempotency:
            raise Conflict("idempotency key already used")
        self._uow.work.idempotency[(scope, key)] = record


class _Outbox:
    def __init__(self, uow: InMemoryIdentityUnitOfWork) -> None:
        self._uow = uow

    def append(self, events: Sequence[DomainEvent]) -> None:
        self._uow.work.outbox.extend(events)


class InMemoryIdentityUnitOfWork:
    def __init__(self, store: InMemoryIdentityStore) -> None:
        self._store = store
        self.work = _State()
        self.changed: set[UUID] = set()
        self.changed_verifications: set[UUID] = set()
        self._accounts = _Accounts(self)
        self._tokens = _Tokens(self)
        self._sessions = _Sessions(self)
        self._email_log = _EmailLog(self)
        self._verifications = _Verifications(self)
        self._audit = _Audit(self)
        self._payment_methods = _PaymentMethods(self)
        self._avatars = _Avatars(self)
        self._idempotency = _Idempotency(self)
        self._outbox = _Outbox(self)

    @property
    def outbox(self) -> _Outbox:
        return self._outbox

    @property
    def verifications(self) -> _Verifications:
        return self._verifications

    @property
    def audit(self) -> _Audit:
        return self._audit

    @property
    def payment_methods(self) -> _PaymentMethods:
        return self._payment_methods

    @property
    def avatars(self) -> _Avatars:
        return self._avatars

    @property
    def idempotency(self) -> _Idempotency:
        return self._idempotency

    @property
    def accounts(self) -> _Accounts:
        return self._accounts

    @property
    def tokens(self) -> _Tokens:
        return self._tokens

    @property
    def sessions(self) -> _Sessions:
        return self._sessions

    @property
    def email_log(self) -> _EmailLog:
        return self._email_log

    def __enter__(self) -> Self:
        self._store.lock.acquire()
        self.work = deepcopy(self._store.state)
        self.changed = set()
        self.changed_verifications = set()
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None:
        self.work = _State()
        self._store.lock.release()

    def commit(self) -> None:
        for account_id in self.changed:
            self.work.accounts[account_id].version += 1
        for account_id in self.changed_verifications:
            self.work.verifications[account_id].version += 1
        self._store.state = deepcopy(self.work)
        self.changed = set()
        self.changed_verifications = set()
