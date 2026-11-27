"""Collections follow-up on late loans (ADR 0031): notes, promises to pay and who is on it.

Staff who chase late payments write down each call, SMS or visit, the borrower's reason and any
promise to pay. A promise is marked kept or broken from the loan's real repayments. One person
can be put on a loan so two people do not call the same borrower. Nothing here moves money.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime
from typing import Protocol
from uuid import UUID, uuid4

from lending.servicing.application.ports import UnitOfWork
from lending.servicing.domain.follow_up import (
    Assignment,
    Channel,
    FollowUp,
    Outcome,
    Promise,
    PromiseState,
    Reason,
)
from lending.servicing.domain.loan import AttemptStatus, Loan
from lending.shared.application.errors import InvalidRequest, NotFound, PermissionDenied
from lending.shared.application.ports import Clock
from lending.shared.application.security import Actor, Role
from lending.shared.domain.calendar import KAMPALA
from lending.shared.domain.money import Money

READERS = (Role.LOAN_OFFICER, Role.CREDIT_MANAGER, Role.OPERATIONS, Role.AUDITOR)
WRITERS = (Role.LOAN_OFFICER, Role.CREDIT_MANAGER, Role.OPERATIONS)
# Only a manager can put someone else on a loan; anyone who chases can take one themselves.
ASSIGNERS = (Role.CREDIT_MANAGER, Role.OPERATIONS)


class FollowUpStore(Protocol):
    def add(self, follow_up: FollowUp) -> None: ...

    def for_loan(self, loan_id: UUID) -> list[FollowUp]:
        """Newest first."""
        ...

    def latest_for(self, loan_ids: list[UUID]) -> dict[UUID, FollowUp]:
        """The newest follow-up per loan, for list pages."""
        ...

    def latest_promise_for(self, loan_ids: list[UUID]) -> dict[UUID, FollowUp]:
        """The newest follow-up with a promise, per loan."""
        ...

    def assign(self, assignment: Assignment) -> None: ...

    def assignments(self, loan_ids: list[UUID]) -> dict[UUID, Assignment]:
        """Only loans someone is on."""
        ...


@dataclass(frozen=True, slots=True)
class PromiseView:
    amount: str
    currency: str
    by: str
    made_at: str
    state: str
    paid_since: str


@dataclass(frozen=True, slots=True)
class FollowUpView:
    id: str
    loan_id: str
    author_id: str
    author_name: str | None
    at: str
    channel: str
    outcome: str | None
    reason: str | None
    note: str
    promise: PromiseView | None


@dataclass(frozen=True, slots=True)
class AssigneeView:
    staff_id: str
    staff_name: str | None
    at: str


@dataclass(frozen=True, slots=True)
class LoanFollowUpView:
    """Everything the collections panel of a loan shows."""

    loan_id: str
    assignee: AssigneeView | None
    promise: PromiseView | None  # the newest promise, if any
    items: tuple[FollowUpView, ...]


@dataclass(frozen=True, slots=True)
class FollowUpSummary:
    """One line per late loan in the list: who is on it, the last contact and the promise."""

    loan_id: str
    assignee: AssigneeView | None
    last_at: str | None
    last_channel: str | None
    last_outcome: str | None
    promise: PromiseView | None


@dataclass(frozen=True, slots=True)
class RecordFollowUp:
    channel: str
    outcome: str | None = None
    reason: str | None = None
    note: str = ""
    promise_amount: str | None = None
    promise_by: date | None = None


def _require_any(actor: Actor, roles: tuple[Role, ...]) -> None:
    if not any(actor.has(role) for role in roles):
        raise PermissionDenied(f"requires one of the roles {[r.value for r in roles]}")


def _parse_uuid(value: str) -> UUID:
    try:
        return UUID(value)
    except ValueError:
        raise NotFound("loan not found") from None


def _enum[E](kind: type[E], value: str | None, field: str) -> E | None:
    if value is None or value == "":
        return None
    try:
        return kind(value)  # type: ignore[call-arg]
    except ValueError:
        raise InvalidRequest(f"unknown {field} '{value}'") from None


def _paid_since(loan: Loan, since: datetime) -> Money:
    total = sum(
        (
            r.amount.amount
            for r in loan.repayments
            if r.status is AttemptStatus.SUCCEEDED and r.updated_at >= since
        ),
        start=0,
    )
    return Money.of(total, loan.currency)


def _promise_view(f: FollowUp, loan: Loan | None, today: date) -> PromiseView | None:
    if f.promise is None:
        return None
    paid = _paid_since(loan, f.at) if loan is not None else Money.of(0, f.promise.amount.currency)
    return PromiseView(
        amount=f"{f.promise.amount.amount:f}",
        currency=f.promise.amount.currency,
        by=f.promise.by.isoformat(),
        made_at=f.at.isoformat(),
        state=f.promise.state(paid, today).value,
        paid_since=f"{paid.amount:f}",
    )


def _view(f: FollowUp, loan: Loan | None, today: date) -> FollowUpView:
    return FollowUpView(
        id=str(f.id),
        loan_id=str(f.loan_id),
        author_id=f.author_id,
        author_name=f.author_name,
        at=f.at.isoformat(),
        channel=f.channel.value,
        outcome=f.outcome.value if f.outcome else None,
        reason=f.reason.value if f.reason else None,
        note=f.note,
        promise=_promise_view(f, loan, today),
    )


def _assignee(a: Assignment | None) -> AssigneeView | None:
    if a is None or a.staff_id is None:
        return None
    return AssigneeView(staff_id=a.staff_id, staff_name=a.staff_name, at=a.at.isoformat())


class FollowUpService:
    def __init__(
        self, *, uow_factory: Callable[[], UnitOfWork], store: FollowUpStore, clock: Clock
    ) -> None:
        self._uow_factory = uow_factory
        self._store = store
        self._clock = clock

    def _today(self) -> date:
        return self._clock.now().astimezone(KAMPALA).date()

    def _loan(self, loan_id: UUID) -> Loan:
        with self._uow_factory() as uow:
            loan = uow.loans.get(loan_id)
        if loan is None:
            raise NotFound("loan not found")
        return loan

    def for_loan(self, actor: Actor, loan_id: str) -> LoanFollowUpView:
        _require_any(actor, READERS)
        lid = _parse_uuid(loan_id)
        loan = self._loan(lid)
        today = self._today()
        items = self._store.for_loan(lid)
        newest_promise = next((f for f in items if f.promise is not None), None)
        return LoanFollowUpView(
            loan_id=str(lid),
            assignee=_assignee(self._store.assignments([lid]).get(lid)),
            promise=_promise_view(newest_promise, loan, today) if newest_promise else None,
            items=tuple(_view(f, loan, today) for f in items),
        )

    def record(self, actor: Actor, loan_id: str, cmd: RecordFollowUp) -> LoanFollowUpView:
        _require_any(actor, WRITERS)
        lid = _parse_uuid(loan_id)
        loan = self._loan(lid)
        channel = _enum(Channel, cmd.channel, "channel")
        if channel is None:
            raise InvalidRequest("say how you followed up")
        promise = None
        if (cmd.promise_amount is None) != (cmd.promise_by is None):
            raise InvalidRequest("a promise needs both an amount and a day")
        if cmd.promise_amount is not None and cmd.promise_by is not None:
            try:
                amount = Money.of(cmd.promise_amount, loan.currency)
            except Exception:
                raise InvalidRequest("the promised amount is not a number") from None
            promise = Promise(amount=amount, by=cmd.promise_by)
        now = self._clock.now()
        follow_up = FollowUp.record(
            id=uuid4(),
            loan_id=lid,
            author_id=actor.id,
            author_name=actor.display_name or actor.email,
            at=now,
            channel=channel,
            outcome=_enum(Outcome, cmd.outcome, "outcome"),
            reason=_enum(Reason, cmd.reason, "reason"),
            note=cmd.note,
            promise=promise,
            loan_currency=loan.currency,
        )
        self._store.add(follow_up)
        return self.for_loan(actor, loan_id)

    def assign(
        self, actor: Actor, loan_id: str, staff_id: str | None, staff_name: str | None
    ) -> LoanFollowUpView:
        """`staff_id=None` takes the loan off whoever had it. Taking it yourself needs only to be
        someone who chases; putting another person on it needs a manager."""
        _require_any(actor, WRITERS)
        if staff_id is not None and staff_id != actor.id:
            _require_any(actor, ASSIGNERS)
        lid = _parse_uuid(loan_id)
        self._loan(lid)
        if staff_id == actor.id:
            staff_name = actor.display_name or actor.email
        self._store.assign(
            Assignment(
                loan_id=lid,
                staff_id=staff_id,
                staff_name=staff_name if staff_id else None,
                by=actor.id,
                at=self._clock.now(),
            )
        )
        return self.for_loan(actor, loan_id)

    def summaries(self, actor: Actor, loan_ids: list[str]) -> list[FollowUpSummary]:
        """For the late loans list: one line per loan asked about, in the same order."""
        _require_any(actor, READERS)
        ids = [_parse_uuid(i) for i in loan_ids[:200]]
        if not ids:
            return []
        today = self._today()
        latest = self._store.latest_for(ids)
        promises = self._store.latest_promise_for(ids)
        assigned = self._store.assignments(ids)
        loans: dict[UUID, Loan] = {}
        if promises:
            with self._uow_factory() as uow:
                for lid in promises:
                    found = uow.loans.get(lid)
                    if found is not None:
                        loans[lid] = found
        out = []
        for lid in ids:
            last = latest.get(lid)
            p = promises.get(lid)
            out.append(
                FollowUpSummary(
                    loan_id=str(lid),
                    assignee=_assignee(assigned.get(lid)),
                    last_at=last.at.isoformat() if last else None,
                    last_channel=last.channel.value if last else None,
                    last_outcome=last.outcome.value if last and last.outcome else None,
                    promise=_promise_view(p, loans.get(lid), today) if p else None,
                )
            )
        return out


__all__ = [
    "ASSIGNERS",
    "READERS",
    "WRITERS",
    "FollowUpService",
    "FollowUpStore",
    "PromiseState",
    "RecordFollowUp",
]
