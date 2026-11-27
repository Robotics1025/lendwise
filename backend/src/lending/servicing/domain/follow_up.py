"""Collections follow-up on a late loan (ADR 0031): what staff did, what the borrower said,
and any promise to pay. Records are append-only; a mistake is corrected with a new record.

A follow-up never changes the loan or its balance. It is the team's memory of who called whom.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime
from enum import StrEnum
from uuid import UUID

from lending.shared.domain.model import DomainError
from lending.shared.domain.money import Money

NOTE_MAX = 1000


class InvalidFollowUp(DomainError):
    pass


class Channel(StrEnum):
    CALL = "call"
    SMS = "sms"
    VISIT = "visit"
    NOTE = "note"  # nothing was sent; staff are writing down what they know


class Outcome(StrEnum):
    REACHED = "reached"
    NO_ANSWER = "no_answer"
    WRONG_NUMBER = "wrong_number"
    PHONE_OFF = "phone_off"


class Reason(StrEnum):
    """Why the borrower says they have not paid."""

    NO_MONEY = "no_money"
    WAITING_FOR_INCOME = "waiting_for_income"
    FORGOT = "forgot"
    SICK_OR_EMERGENCY = "sick_or_emergency"
    PAYMENT_PROBLEM = "payment_problem"
    DISPUTES_LOAN = "disputes_loan"
    REFUSES = "refuses"
    OTHER = "other"


class PromiseState(StrEnum):
    WAITING = "waiting"  # the promised day has not passed
    KEPT = "kept"  # enough was paid by the promised day
    BROKEN = "broken"  # the day passed without enough paid


@dataclass(frozen=True, slots=True)
class Promise:
    amount: Money
    by: date

    def state(self, paid_since: Money, today: date) -> PromiseState:
        """`paid_since` is what the borrower paid after the promise was made."""
        if paid_since.amount >= self.amount.amount:
            return PromiseState.KEPT
        return PromiseState.WAITING if today <= self.by else PromiseState.BROKEN


@dataclass(frozen=True, slots=True)
class FollowUp:
    id: UUID
    loan_id: UUID
    author_id: str
    author_name: str | None
    at: datetime
    channel: Channel
    outcome: Outcome | None
    reason: Reason | None
    note: str
    promise: Promise | None

    @classmethod
    def record(
        cls,
        *,
        id: UUID,
        loan_id: UUID,
        author_id: str,
        author_name: str | None,
        at: datetime,
        channel: Channel,
        outcome: Outcome | None,
        reason: Reason | None,
        note: str,
        promise: Promise | None,
        loan_currency: str,
    ) -> FollowUp:
        if at.tzinfo is None:
            raise InvalidFollowUp("time must be timezone-aware")
        note = note.strip()
        if len(note) > NOTE_MAX:
            raise InvalidFollowUp(f"note must be at most {NOTE_MAX} characters")
        if channel is Channel.NOTE and outcome is not None:
            raise InvalidFollowUp("a written note has no call outcome")
        if channel is not Channel.NOTE and outcome is None:
            raise InvalidFollowUp("say whether the borrower was reached")
        if outcome is not None and outcome is not Outcome.REACHED and (reason or promise):
            raise InvalidFollowUp("a reason or promise needs the borrower to have been reached")
        if promise is not None:
            if promise.amount.currency != loan_currency:
                raise InvalidFollowUp("the promise must be in the loan's currency")
            if promise.amount.amount <= 0:
                raise InvalidFollowUp("the promised amount must be more than zero")
            if promise.by < at.date():
                raise InvalidFollowUp("the promised day cannot be in the past")
        if not note and reason is None and promise is None and outcome is None:
            raise InvalidFollowUp("write what happened")
        return cls(
            id=id,
            loan_id=loan_id,
            author_id=author_id,
            author_name=author_name,
            at=at,
            channel=channel,
            outcome=outcome,
            reason=reason,
            note=note,
            promise=promise,
        )


@dataclass(frozen=True, slots=True)
class Assignment:
    """Who on the team is following up this late loan. None when nobody is."""

    loan_id: UUID
    staff_id: str | None
    staff_name: str | None
    by: str
    at: datetime
