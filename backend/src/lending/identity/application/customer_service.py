"""Staff reads of borrower accounts (Customer 360) and of the identity audit log.

Contract: docs/api/mvp-contract.md "Customers" and "Audit log". Read-only: nothing here changes
an account. NINs stay masked for every role (last four shown); phone numbers show their last
three digits except to `operations`, who handle payouts.
"""

from __future__ import annotations

import base64
import binascii
from collections.abc import Callable
from datetime import datetime
from uuid import UUID

from lending.identity.application.customer_views import (
    AuditLogEntryView,
    AuditLogPage,
    CustomerPage,
    CustomerSummaryView,
    CustomerView,
    FollowUpList,
    FollowUpView,
)
from lending.identity.application.ports import AuditEntry, CustomerPosition, UnitOfWork
from lending.identity.domain.account import BORROWER_ROLE, invite_codes
from lending.identity.domain.activation import FOLLOW_UP_ACTION, parse_outcome
from lending.identity.domain.customer_search import QUERY_MAX_LENGTH
from lending.shared.application.errors import InvalidRequest, NotFound, PermissionDenied
from lending.shared.application.ports import Clock
from lending.shared.application.security import Actor, Role

CUSTOMER_READERS = (Role.ADMIN, Role.AUDITOR)
AUDIT_READERS = (Role.ADMIN, Role.AUDITOR)
FOLLOW_UP_WRITERS = (Role.ADMIN,)
FULL_NUMBER_READERS = (Role.ADMIN,)
MAX_LIMIT = 100
REFERRALS_SHOWN = 50
HISTORY_SHOWN = 200


def _require_any(actor: Actor, roles: tuple[Role, ...]) -> None:
    if not any(actor.has(role) for role in roles):
        raise PermissionDenied(f"requires one of the roles {[r.value for r in roles]}")


def _full_numbers(actor: Actor) -> bool:
    return any(actor.has(role) for role in FULL_NUMBER_READERS)


def _check_limit(limit: int) -> None:
    if isinstance(limit, bool) or not 1 <= limit <= MAX_LIMIT:
        raise InvalidRequest(f"limit must be between 1 and {MAX_LIMIT}")


def _encode(raw: str) -> str:
    return base64.urlsafe_b64encode(raw.encode()).decode()


def _decode(cursor: str) -> str:
    try:
        return base64.urlsafe_b64decode(cursor.encode("ascii")).decode()
    except (ValueError, UnicodeError, binascii.Error):
        raise InvalidRequest("invalid pagination cursor") from None


def encode_customer_cursor(position: CustomerPosition) -> str:
    return _encode(f"{position.created_at.isoformat()}|{position.account_id}")


def decode_customer_cursor(cursor: str) -> CustomerPosition:
    try:
        at, account_id = _decode(cursor).split("|")
        created_at = datetime.fromisoformat(at)
        if created_at.utcoffset() is None:
            raise ValueError("naive timestamp")
        return CustomerPosition(created_at, UUID(account_id))
    except ValueError:
        raise InvalidRequest("invalid pagination cursor") from None


def decode_audit_cursor(cursor: str) -> int:
    raw = _decode(cursor)
    if not raw.isdigit() or int(raw) < 1:
        raise InvalidRequest("invalid pagination cursor")
    return int(raw)


class CustomerService:
    def __init__(self, *, uow_factory: Callable[[], UnitOfWork], clock: Clock) -> None:
        self._uow_factory = uow_factory
        self._clock = clock

    def record_follow_up(self, actor: Actor, customer_id: str, outcome: str) -> FollowUpView:
        """Record how an activation call to a borrower went; the latest outcome is the status."""
        _require_any(actor, FOLLOW_UP_WRITERS)
        chosen = parse_outcome(outcome)
        if chosen is None:
            raise InvalidRequest(f"unknown follow-up outcome {outcome!r}")
        try:
            key = UUID(customer_id)
        except ValueError:
            raise NotFound(f"customer {customer_id} not found") from None
        entry = AuditEntry(
            occurred_at=self._clock.now(),
            actor_id=actor.id,
            action=FOLLOW_UP_ACTION,
            account_id=key,
            detail={"outcome": chosen.value},
        )
        with self._uow_factory() as uow:
            account = uow.accounts.get(key)
            if account is None or BORROWER_ROLE not in account.roles:
                raise NotFound(f"customer {customer_id} not found")
            uow.audit.append(entry)
            uow.commit()
        return FollowUpView.of(entry)

    def follow_ups(self, actor: Actor) -> FollowUpList:
        """The latest activation follow-up outcome of every borrower who has one."""
        _require_any(actor, CUSTOMER_READERS)
        with self._uow_factory() as uow:
            rows = uow.audit.latest_by_action(FOLLOW_UP_ACTION)
        return FollowUpList(items=tuple(FollowUpView.of(r.entry) for r in rows))

    def list_customers(
        self, actor: Actor, *, query: str | None = None, cursor: str | None = None, limit: int = 20
    ) -> CustomerPage:
        """Borrowers, newest first; `query` searches name, email, phone and NIN ending."""
        _require_any(actor, CUSTOMER_READERS)
        _check_limit(limit)
        if query is not None and len(query) > QUERY_MAX_LENGTH:
            raise InvalidRequest(f"query must be at most {QUERY_MAX_LENGTH} characters")
        before = None if cursor is None else decode_customer_cursor(cursor)
        with self._uow_factory() as uow:
            rows = uow.accounts.search_borrowers(query, before, limit + 1)
            page = rows[:limit]
            statuses = uow.verifications.statuses([a.id for a in page])
        full = _full_numbers(actor)
        next_cursor = None
        if len(rows) > limit:
            next_cursor = encode_customer_cursor(CustomerPosition(page[-1].created_at, page[-1].id))
        return CustomerPage(
            items=tuple(
                CustomerSummaryView.of(a, statuses.get(a.id), full_numbers=full) for a in page
            ),
            next_cursor=next_cursor,
        )

    def get_customer(self, actor: Actor, customer_id: str) -> CustomerView:
        _require_any(actor, CUSTOMER_READERS)
        try:
            key = UUID(customer_id)
        except ValueError:
            raise NotFound(f"customer {customer_id} not found") from None
        with self._uow_factory() as uow:
            account = uow.accounts.get(key)
            if account is None or BORROWER_ROLE not in account.roles:
                raise NotFound(f"customer {customer_id} not found")
            verification = uow.verifications.get(key)
            avatar = uow.avatars.get(key)
            history = [
                r
                for r in uow.audit.page(key, None, HISTORY_SHOWN)
                if r.entry.action.startswith("identity.")
            ]
            referred = (
                []
                if account.login_phone is None
                else [
                    friend
                    for friend in uow.accounts.list_referred(
                        invite_codes(account.login_phone), REFERRALS_SHOWN
                    )
                    if friend.id != account.id
                ]
            )
        return CustomerView.of(
            account,
            verification,
            history,
            referred,
            full_numbers=_full_numbers(actor),
            avatar_version=None if avatar is None else avatar.version,
        )

    def audit_log(
        self,
        actor: Actor,
        *,
        account_id: str | None = None,
        cursor: str | None = None,
        limit: int = 50,
    ) -> AuditLogPage:
        """Identity and staff audit entries, newest first, optionally for one account."""
        _require_any(actor, AUDIT_READERS)
        _check_limit(limit)
        key = None
        if account_id is not None:
            try:
                key = UUID(account_id)
            except ValueError:
                raise InvalidRequest("account_id must be a UUID") from None
        before = None if cursor is None else decode_audit_cursor(cursor)
        with self._uow_factory() as uow:
            rows = uow.audit.page(key, before, limit + 1)
        page = rows[:limit]
        next_cursor = _encode(str(page[-1].id)) if len(rows) > limit else None
        return AuditLogPage(
            items=tuple(AuditLogEntryView.of(r) for r in page), next_cursor=next_cursor
        )
