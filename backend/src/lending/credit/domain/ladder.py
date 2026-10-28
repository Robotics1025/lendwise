"""BorrowerLimit aggregate: one borrower's place on the limit ladder (ADR 0007).

The limit itself is never stored for ladder borrowers: it is the in-force policy's amount at
the borrower's level, so publishing a new policy re-prices every level index at once. A manual
override stores an amount, which holds until the next ladder event.

Ladder rules, applied when a loan closes (`LoanClosed`, reported by servicing once it exists):

    repaid_on_time        promote one level (top level: hold); a frozen borrower holds
    repaid_late           hold
    defaulted             demote to the start level and freeze new applications
    repaid_after_default  unfreeze; the level stays where the default left it

A borrower without a record is at the policy's start level; a record (with a `policy_start`
entry) is created by their first limit event.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from lending.credit.domain.events import BorrowingLimitChanged
from lending.credit.domain.policy import POLICY_CURRENCY, LimitPolicyTerms
from lending.shared.domain.model import AggregateRoot, DomainError, require_utc
from lending.shared.domain.money import Money

REASON_MIN, REASON_MAX = 5, 500


class InvalidLimit(DomainError):
    pass


class LoanOutcome(StrEnum):
    REPAID_ON_TIME = "repaid_on_time"
    REPAID_LATE = "repaid_late"
    DEFAULTED = "defaulted"
    REPAID_AFTER_DEFAULT = "repaid_after_default"


class LimitCause(StrEnum):
    """Mirrors `LimitChange.cause` in packages/api-types."""

    POLICY_START = "policy_start"
    PROMOTION = "promotion"
    HOLD = "hold"
    DEMOTION = "demotion"
    MANUAL = "manual"
    POLICY_CHANGE = "policy_change"


@dataclass(frozen=True, slots=True)
class LoanClosed:
    """A loan finished, classified by servicing against the policy's `default_after_days`."""

    loan_id: str
    borrower_id: str
    outcome: LoanOutcome
    occurred_at: datetime

    def __post_init__(self) -> None:
        if not self.loan_id or not self.borrower_id:
            raise InvalidLimit("loan and borrower are required")
        object.__setattr__(self, "outcome", LoanOutcome(self.outcome))
        object.__setattr__(self, "occurred_at", require_utc(self.occurred_at, "occurred_at"))


@dataclass(frozen=True, slots=True)
class LimitChange:
    at: datetime
    from_limit: Money
    to_limit: Money
    cause: LimitCause
    actor_id: str | None = None
    reason: str | None = None


class BorrowerLimit(AggregateRoot):
    def __init__(
        self,
        *,
        borrower_id: str,
        level: int,
        frozen: bool,
        manual_limit: Money | None,
        history: Iterable[LimitChange],
        updated_at: datetime,
        version: int = 0,
    ) -> None:
        """Reconstitute a record. Use `start` for a borrower's first limit event."""
        super().__init__()
        if not borrower_id:
            raise DomainError("borrower is required")
        if level < 1:
            raise DomainError("level must be positive")
        if manual_limit is not None and manual_limit.currency != POLICY_CURRENCY:
            raise DomainError(f"limits are {POLICY_CURRENCY} amounts")
        self._borrower_id = borrower_id
        self._level = level
        self._frozen = frozen
        self._manual_limit = manual_limit
        self._history = list(history)
        self._updated_at = require_utc(updated_at, "updated_at")
        # Changes made since the record was loaded; persistence appends them to the history.
        self._unsaved: list[LimitChange] = []
        self.version = version

    @classmethod
    def start(cls, borrower_id: str, policy: LimitPolicyTerms, at: datetime) -> BorrowerLimit:
        at = require_utc(at, "at")
        record = cls(
            borrower_id=borrower_id,
            level=policy.start_level,
            frozen=False,
            manual_limit=None,
            history=(),
            updated_at=at,
        )
        start = policy.start_limit
        record._change(LimitChange(at, start, start, LimitCause.POLICY_START))
        return record

    # --- Commands ------------------------------------------------------------------------

    def close_loan(self, fact: LoanClosed, policy: LimitPolicyTerms) -> LimitChange:
        if fact.borrower_id != self._borrower_id:
            raise InvalidLimit("the loan belongs to another borrower")
        before = self.limit(policy)
        level = policy.clamp(self._level)
        reason: str | None = None
        match fact.outcome:
            case LoanOutcome.REPAID_ON_TIME if not self._frozen and level < policy.top_level:
                level, cause = level + 1, LimitCause.PROMOTION
            case LoanOutcome.REPAID_ON_TIME:
                cause = LimitCause.HOLD
                reason = "borrowing is frozen" if self._frozen else "already at the top level"
            case LoanOutcome.REPAID_LATE:
                cause, reason = LimitCause.HOLD, "repaid after the due date"
            case LoanOutcome.DEFAULTED:
                level, cause = policy.start_level, LimitCause.DEMOTION
                self._frozen, reason = True, "loan defaulted; borrowing frozen"
            case LoanOutcome.REPAID_AFTER_DEFAULT:
                cause = LimitCause.HOLD
                reason = "defaulted loan repaid; borrowing unfrozen"
                self._frozen = False
        self._level = level
        # A ladder event ends any manual override (ADR 0007 decision 4).
        self._manual_limit = None
        return self._change(
            LimitChange(fact.occurred_at, before, self.limit(policy), cause, None, reason)
        )

    def adjust(
        self,
        limit: Money,
        *,
        ceiling: Money,
        actor_id: str,
        reason: str,
        at: datetime,
        policy: LimitPolicyTerms,
    ) -> LimitChange:
        """A credit manager sets the limit by hand, with a reason; audited in the history."""
        if limit.currency != POLICY_CURRENCY or limit.amount < 0:
            raise InvalidLimit(f"a limit must be a non-negative {POLICY_CURRENCY} amount")
        if limit > ceiling:
            raise InvalidLimit(f"a limit cannot exceed the highest product maximum ({ceiling})")
        text = reason.strip() if isinstance(reason, str) else ""
        if not REASON_MIN <= len(text) <= REASON_MAX:
            raise InvalidLimit(f"a reason of {REASON_MIN} to {REASON_MAX} characters is required")
        if not actor_id:
            raise InvalidLimit("an actor is required")
        before = self.limit(policy)
        self._manual_limit = limit
        return self._change(
            LimitChange(require_utc(at, "at"), before, limit, LimitCause.MANUAL, actor_id, text)
        )

    def remap(
        self,
        old: LimitPolicyTerms,
        new: LimitPolicyTerms,
        *,
        version: int,
        actor_id: str,
        at: datetime,
    ) -> LimitChange | None:
        """A new policy took force: keep the level index, priced by the new ladder.

        A manual override keeps its amount, so it gets no entry.
        """
        before = self.limit(old)
        self._level = new.clamp(self._level)
        if self._manual_limit is not None:
            return None
        reason = f"limit policy v{version} published"
        return self._change(
            LimitChange(
                require_utc(at, "at"),
                before,
                self.limit(new),
                LimitCause.POLICY_CHANGE,
                actor_id,
                reason,
            )
        )

    # --- Queries -------------------------------------------------------------------------

    def limit(self, policy: LimitPolicyTerms) -> Money:
        if self._manual_limit is not None:
            return self._manual_limit
        return policy.limit_at(self._level)

    @property
    def borrower_id(self) -> str:
        return self._borrower_id

    @property
    def level(self) -> int:
        return self._level

    @property
    def frozen(self) -> bool:
        return self._frozen

    @property
    def manual_limit(self) -> Money | None:
        return self._manual_limit

    @property
    def history(self) -> tuple[LimitChange, ...]:
        return tuple(self._history)

    @property
    def updated_at(self) -> datetime:
        return self._updated_at

    def take_unsaved(self) -> list[LimitChange]:
        """History entries added since loading; the persistence adapter appends them."""
        unsaved, self._unsaved = self._unsaved, []
        return unsaved

    def _change(self, change: LimitChange) -> LimitChange:
        self._history.append(change)
        self._unsaved.append(change)
        self._updated_at = max(self._updated_at, change.at)
        self._record(
            BorrowingLimitChanged(
                occurred_at=change.at,
                borrower_id=self._borrower_id,
                cause=change.cause.value,
                from_limit=change.from_limit,
                to_limit=change.to_limit,
                frozen=self._frozen,
                actor_id=change.actor_id,
                reason=change.reason,
            )
        )
        return change
