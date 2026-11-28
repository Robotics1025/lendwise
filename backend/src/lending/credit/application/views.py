"""Read models returned by the credit service (API contract `BorrowingLimit`, `LimitPolicyView`)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from lending.credit.domain.ladder import BorrowerLimit, LimitChange
from lending.credit.domain.policy import POLICY_CURRENCY, LimitPolicyTerms, PolicyVersion
from lending.shared.application.serialization import from_primitive, omit_if_none, to_primitive
from lending.shared.domain.money import Money


def money_str(value: Money) -> str:
    return f"{value.amount:f}"


def ugx_words(value: Money) -> str:
    return f"{value.currency} {value.amount:,f}"


@dataclass(frozen=True, slots=True)
class LimitLevelView:
    level: int
    limit: str
    monthly_interest_rate: str | None = None
    fee_percent: str | None = None
    late_fee_percent: str | None = None


@dataclass(frozen=True, slots=True)
class LimitChangeView:
    at: str
    from_limit: str
    to_limit: str
    cause: str
    actor_id: str | None
    reason: str | None

    @classmethod
    def of(cls, change: LimitChange) -> LimitChangeView:
        return cls(
            at=change.at.isoformat(),
            from_limit=money_str(change.from_limit),
            to_limit=money_str(change.to_limit),
            cause=change.cause.value,
            actor_id=change.actor_id,
            reason=change.reason,
        )


def _levels(terms: LimitPolicyTerms) -> tuple[LimitLevelView, ...]:
    return tuple(
        LimitLevelView(
            lv.level,
            money_str(lv.limit),
            None if lv.monthly_interest_rate is None else f"{lv.monthly_interest_rate:f}",
            None if lv.fee_percent is None else f"{lv.fee_percent:f}",
            None if lv.late_fee_percent is None else f"{lv.late_fee_percent:f}",
        )
        for lv in terms.levels
    )


class _Json:
    __slots__ = ()

    def to_dict(self) -> dict[str, Any]:
        return dict(to_primitive(self))

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), sort_keys=True)


@dataclass(frozen=True, slots=True)
class BorrowingLimitView(_Json):
    """`BorrowingLimit`; staff responses add `history` (newest first), borrowers never see it."""

    borrower_id: str
    currency: str
    limit: str
    level: int | None
    status: str  # "active" or "frozen"
    source: str  # "policy" or "manual"
    levels: tuple[LimitLevelView, ...]
    next_limit: str | None
    how_to_increase: str | None
    updated_at: str
    history: tuple[LimitChangeView, ...] | None = omit_if_none()

    @classmethod
    def of(
        cls,
        borrower_id: str,
        record: BorrowerLimit | None,
        policy: PolicyVersion,
        *,
        staff: bool,
    ) -> BorrowingLimitView:
        terms = policy.terms
        published_at = policy.published_at or policy.created_at
        level = record.level if record is not None else terms.start_level
        frozen = record is not None and record.frozen
        manual = record is not None and record.manual_limit is not None
        limit = record.limit(terms) if record is not None else terms.start_limit
        nxt: Money | None = None
        if not frozen and not manual and terms.clamp(level) < terms.top_level:
            nxt = terms.limit_at(terms.clamp(level) + 1)
        if frozen:
            how: str | None = "Repay your overdue loan in full to borrow again."
        elif nxt is not None:
            how = f"Repay on time to unlock {ugx_words(nxt)}"
        else:
            how = None
        updated = max(record.updated_at, published_at) if record is not None else published_at
        history = None
        if staff:
            changes = record.history if record is not None else ()
            history = tuple(LimitChangeView.of(c) for c in reversed(changes))
        return cls(
            borrower_id=borrower_id,
            currency=POLICY_CURRENCY,
            limit=money_str(limit),
            level=None if manual else terms.clamp(level),
            status="frozen" if frozen else "active",
            source="manual" if manual else "policy",
            levels=_levels(terms),
            next_limit=None if nxt is None else money_str(nxt),
            how_to_increase=how,
            updated_at=updated.isoformat(),
            history=history,
        )

    @classmethod
    def from_json(cls, raw: str) -> BorrowingLimitView:
        return from_primitive(cls, json.loads(raw))


@dataclass(frozen=True, slots=True)
class LimitPolicyView(_Json):
    levels: tuple[LimitLevelView, ...]
    start_level: int
    default_after_days: int
    min_amount: str | None
    version: int
    status: str
    author_id: str
    approver_id: str | None
    created_at: str
    published_at: str | None

    @classmethod
    def of(cls, version: PolicyVersion) -> LimitPolicyView:
        return cls(
            levels=_levels(version.terms),
            start_level=version.terms.start_level,
            default_after_days=version.terms.default_after_days,
            min_amount=None
            if version.terms.min_amount is None
            else money_str(version.terms.min_amount),
            version=version.number,
            status=version.status.value,
            author_id=version.author_id,
            approver_id=version.approver_id,
            created_at=version.created_at.isoformat(),
            published_at=None if version.published_at is None else version.published_at.isoformat(),
        )

    @classmethod
    def from_json(cls, raw: str) -> LimitPolicyView:
        return from_primitive(cls, json.loads(raw))
