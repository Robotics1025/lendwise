"""LimitPolicy aggregate: versioned borrowing-limit ladders with maker-checker (ADR 0007).

Lifecycle of a version: DRAFT -> PUBLISHED -> RETIRED.

- Only a draft is editable, and only by its author; there is at most one draft at a time.
- Publishing needs an approver who is not the author. It retires the previously published
  version, so exactly one version is in force once anything has been published.
- Level amounts are drafts of lending policy until the client approves them; code never
  invents them.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, replace
from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from itertools import pairwise

from lending.credit.domain.events import (
    LimitPolicyDrafted,
    LimitPolicyPublished,
    LimitPolicyRevised,
)
from lending.shared.domain.model import AggregateRoot, DomainError, StateConflict, require_utc
from lending.shared.domain.money import Money

POLICY_CURRENCY = "UGX"
MAX_LEVELS = 50
# Loan pricing lives on the levels (ADR 0032): a monthly flat interest rate and a processing fee,
# both in percent. The legal cap on the rate is configuration, checked by the application layer.
MAX_RATE_PERCENT = Decimal(100)
MAX_FEE_PERCENT = Decimal(30)
PERCENT_STEP = Decimal("0.0001")
# Every level borrows for 1 to 4 weeks, one payment a week (owner decision, ADR 0032).
LOAN_WEEKS = (1, 2, 3, 4)


class InvalidPolicy(DomainError):
    pass


class MakerCheckerViolation(DomainError):
    """The approver of a policy version also authored it."""


class NotTheAuthor(DomainError):
    """Only the author of a draft may edit it."""


class UnknownPolicyVersion(DomainError):
    pass


class PolicyStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"
    RETIRED = "retired"


@dataclass(frozen=True, slots=True)
class LimitLevel:
    level: int
    limit: Money
    # Pricing for loans taken at this level, in percent. None only on versions written before
    # pricing moved onto levels (ADR 0032); such a version cannot price a loan.
    monthly_interest_rate: Decimal | None = None
    fee_percent: Decimal | None = None
    # Percent of a missed weekly payment, charged once when it is missed (ADR 0033). None = 0.
    late_fee_percent: Decimal | None = None

    @property
    def priced(self) -> bool:
        return self.monthly_interest_rate is not None and self.fee_percent is not None


def _percent(value: object, what: str, ceiling: Decimal) -> Decimal:
    if not isinstance(value, Decimal) or not value.is_finite():
        raise InvalidPolicy(f"{what} must be a number")
    if value < 0 or value > ceiling:
        raise InvalidPolicy(f"{what} must be between 0 and {ceiling}%")
    if value != value.quantize(PERCENT_STEP):
        raise InvalidPolicy(f"{what} can have at most 4 decimal places")
    return value


@dataclass(frozen=True, slots=True)
class LimitPolicyTerms:
    """The ladder: levels 1..n with strictly increasing limits, a start level and default rule."""

    levels: tuple[LimitLevel, ...]
    start_level: int
    # A loan more than this many days overdue counts as defaulted (applied by servicing).
    default_after_days: int
    # The smallest loan anyone may take (ADR 0032). None on versions from before pricing.
    min_amount: Money | None = None

    def __post_init__(self) -> None:
        levels = tuple(self.levels)
        if not levels or len(levels) > MAX_LEVELS:
            raise InvalidPolicy(f"a policy needs between 1 and {MAX_LEVELS} levels")
        if [lv.level for lv in levels] != list(range(1, len(levels) + 1)):
            raise InvalidPolicy("levels must be numbered 1..n in order")
        for lv in levels:
            if not isinstance(lv.limit, Money) or lv.limit.currency != POLICY_CURRENCY:
                raise InvalidPolicy(f"level limits must be {POLICY_CURRENCY} amounts")
            if not lv.limit.is_positive():
                raise InvalidPolicy("level limits must be positive")
        if any(a.limit >= b.limit for a, b in pairwise(levels)):
            raise InvalidPolicy("level limits must increase strictly from one level to the next")
        if not _whole(self.start_level) or not 1 <= self.start_level <= len(levels):
            raise InvalidPolicy(f"start level must be one of the levels 1..{len(levels)}")
        if not _whole(self.default_after_days) or not 1 <= self.default_after_days <= 365:
            raise InvalidPolicy("default_after_days must be between 1 and 365")
        priced = [lv.priced for lv in levels]
        partly = [
            lv.monthly_interest_rate is not None or lv.fee_percent is not None for lv in levels
        ]
        if any(partly) and not all(priced):
            raise InvalidPolicy("every level needs both an interest rate and a fee")
        for lv in levels:
            if lv.priced:
                _percent(lv.monthly_interest_rate, f"level {lv.level} interest", MAX_RATE_PERCENT)
                _percent(lv.fee_percent, f"level {lv.level} fee", MAX_FEE_PERCENT)
            if lv.late_fee_percent is not None:
                _percent(lv.late_fee_percent, f"level {lv.level} late fee", MAX_FEE_PERCENT)
        if self.min_amount is not None:
            if (
                not isinstance(self.min_amount, Money)
                or self.min_amount.currency != POLICY_CURRENCY
            ):
                raise InvalidPolicy(f"the smallest loan must be a {POLICY_CURRENCY} amount")
            if not self.min_amount.is_positive():
                raise InvalidPolicy("the smallest loan must be more than zero")
            if self.min_amount > levels[0].limit:
                raise InvalidPolicy("the smallest loan cannot be more than level 1's limit")
        if all(priced) and self.min_amount is None:
            raise InvalidPolicy("a priced policy needs the smallest loan amount")
        object.__setattr__(self, "levels", levels)

    @property
    def priced(self) -> bool:
        """True when this version can price loans: every level has a rate and fee."""
        return self.min_amount is not None and all(lv.priced for lv in self.levels)

    def level(self, number: int) -> LimitLevel:
        return self.levels[self.clamp(number) - 1]

    @property
    def top_level(self) -> int:
        return len(self.levels)

    def limit_at(self, level: int) -> Money:
        """The limit of `level`, clamped into the ladder (a shorter new ladder caps it)."""
        return self.levels[self.clamp(level) - 1].limit

    def clamp(self, level: int) -> int:
        return max(1, min(level, self.top_level))

    @property
    def start_limit(self) -> Money:
        return self.limit_at(self.start_level)


def _whole(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


@dataclass(frozen=True, slots=True)
class PolicyVersion:
    number: int
    terms: LimitPolicyTerms
    status: PolicyStatus
    author_id: str
    created_at: datetime
    last_edited_at: datetime
    approver_id: str | None = None
    published_at: datetime | None = None
    retired_at: datetime | None = None


class LimitPolicy(AggregateRoot):
    """Every version of the borrowing-limit policy. There is one policy for the lender."""

    def __init__(self, *, versions: Iterable[PolicyVersion] = (), version: int = 0) -> None:
        super().__init__()
        self._versions = list(versions)
        self._check_consistency()
        # Optimistic concurrency token, managed by the persistence adapter.
        self.version = version

    # --- Commands ------------------------------------------------------------------------

    def draft(self, terms: LimitPolicyTerms, *, author_id: str, at: datetime) -> PolicyVersion:
        if self.draft_version is not None:
            raise StateConflict(
                f"limit policy v{self.draft_version.number} is still a draft; edit it instead"
            )
        at = require_utc(at, "created_at")
        draft = PolicyVersion(
            number=len(self._versions) + 1,
            terms=_terms(terms),
            status=PolicyStatus.DRAFT,
            author_id=_actor(author_id),
            created_at=at,
            last_edited_at=at,
        )
        self._versions.append(draft)
        self._record(LimitPolicyDrafted(occurred_at=at, version=draft.number, author_id=author_id))
        return draft

    def revise(
        self, number: int, terms: LimitPolicyTerms, *, editor_id: str, at: datetime
    ) -> PolicyVersion:
        current = self._require(number, PolicyStatus.DRAFT, "edited")
        if editor_id != current.author_id:
            raise NotTheAuthor("only the author of a draft limit policy may edit it")
        revised = replace(
            current,
            terms=_terms(terms),
            last_edited_at=max(current.last_edited_at, require_utc(at, "edited_at")),
        )
        self._put(revised)
        self._record(
            LimitPolicyRevised(
                occurred_at=revised.last_edited_at, version=number, editor_id=editor_id
            )
        )
        return revised

    def publish(
        self, number: int, *, approver_id: str, at: datetime
    ) -> tuple[PolicyVersion, PolicyVersion | None]:
        """Publish a draft; returns it and the version it retired (None for the first)."""
        draft = self._require(number, PolicyStatus.DRAFT, "published")
        approver_id = _actor(approver_id)
        at = require_utc(at, "published_at")
        if approver_id == draft.author_id:
            raise MakerCheckerViolation(
                "a limit policy must be published by someone other than its author"
            )
        if at < draft.last_edited_at:
            raise InvalidPolicy("publication cannot predate the last edit of the draft")
        previous = self.in_force
        if previous is not None:
            previous = replace(previous, status=PolicyStatus.RETIRED, retired_at=at)
            self._put(previous)
        published = replace(
            draft, status=PolicyStatus.PUBLISHED, approver_id=approver_id, published_at=at
        )
        self._put(published)
        self._record(
            LimitPolicyPublished(
                occurred_at=at,
                version=number,
                author_id=draft.author_id,
                approver_id=approver_id,
                retired_version=previous.number if previous is not None else None,
            )
        )
        return published, previous

    # --- Queries -------------------------------------------------------------------------

    @property
    def versions(self) -> tuple[PolicyVersion, ...]:
        return tuple(self._versions)

    @property
    def in_force(self) -> PolicyVersion | None:
        return next((v for v in self._versions if v.status is PolicyStatus.PUBLISHED), None)

    @property
    def draft_version(self) -> PolicyVersion | None:
        return next((v for v in self._versions if v.status is PolicyStatus.DRAFT), None)

    def find(self, number: int) -> PolicyVersion | None:
        return next((v for v in self._versions if v.number == number), None)

    # --- Internals -----------------------------------------------------------------------

    def _check_consistency(self) -> None:
        if [v.number for v in self._versions] != list(range(1, len(self._versions) + 1)):
            raise DomainError("limit policy versions must be numbered 1..n")
        for status in (PolicyStatus.DRAFT, PolicyStatus.PUBLISHED):
            if sum(v.status is status for v in self._versions) > 1:
                raise DomainError(f"limit policy has more than one {status.value} version")
        for v in self._versions:
            if (v.status is PolicyStatus.DRAFT) != (v.approver_id is None):
                raise DomainError(f"limit policy v{v.number} approval contradicts status")
            if v.approver_id is not None and v.approver_id == v.author_id:
                raise MakerCheckerViolation(f"limit policy v{v.number} was self-approved")

    def _require(self, number: int, status: PolicyStatus, action: str) -> PolicyVersion:
        current = self.find(number)
        if current is None:
            raise UnknownPolicyVersion(f"limit policy has no version {number}")
        if current.status is not status:
            raise StateConflict(
                f"limit policy v{number} is {current.status.value}; only a draft can be {action}"
            )
        return current

    def _put(self, updated: PolicyVersion) -> None:
        self._versions[updated.number - 1] = updated


def _terms(terms: LimitPolicyTerms) -> LimitPolicyTerms:
    if not isinstance(terms, LimitPolicyTerms):
        raise InvalidPolicy("policy terms are required")
    return terms


def _actor(actor_id: str) -> str:
    if not isinstance(actor_id, str) or not actor_id.strip():
        raise InvalidPolicy("an actor id is required")
    return actor_id
