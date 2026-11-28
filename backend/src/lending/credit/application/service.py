"""Use cases for limit policies and borrowers' borrowing limits (ADR 0007)."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal, InvalidOperation

from lending.credit.application.commands import (
    AdjustLimit,
    DraftPolicy,
    PolicyTermsInput,
    PublishPolicy,
    RevisePolicy,
)
from lending.credit.application.contracts import BorrowerLimitFacts, LoanTermsFacts
from lending.credit.application.errors import NoLimitPolicy
from lending.credit.application.ports import BorrowerDirectory, UnitOfWork
from lending.credit.application.views import BorrowingLimitView, LimitPolicyView
from lending.credit.domain.ladder import BorrowerLimit, InvalidLimit, LoanClosed
from lending.credit.domain.policy import (
    LOAN_WEEKS,
    POLICY_CURRENCY,
    LimitLevel,
    LimitPolicy,
    LimitPolicyTerms,
    NotTheAuthor,
    PolicyStatus,
    PolicyVersion,
)
from lending.shared.application.errors import (
    Conflict,
    IdempotencyConflict,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.ports import Clock, IdempotencyRecord
from lending.shared.application.security import Actor, Role, require_role
from lending.shared.domain.model import DomainEvent
from lending.shared.domain.money import InvalidMoney, Money

# Legal cap on the monthly interest rate in percent (Tier 4 lenders; env INTEREST_CAP_MONTHLY).
DEFAULT_INTEREST_CAP_MONTHLY = Decimal("2.8")

POLICY_READERS = (
    Role.PRODUCT_MANAGER,
    Role.PRODUCT_APPROVER,
    Role.LOAN_OFFICER,
    Role.CREDIT_MANAGER,
    Role.AUDITOR,
)
LIMIT_READERS = (Role.LOAN_OFFICER, Role.CREDIT_MANAGER, Role.AUDITOR)


def _require_any(actor: Actor, roles: tuple[Role, ...]) -> None:
    if not any(actor.has(role) for role in roles):
        raise PermissionDenied(f"requires one of the roles {[r.value for r in roles]}")


@dataclass(frozen=True, slots=True)
class _Outcome:
    resource_id: str
    response: str  # JSON of the view, stored for replays
    events: list[DomainEvent]


class CreditService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        clock: Clock,
        borrowers: BorrowerDirectory,
        interest_cap: Decimal = DEFAULT_INTEREST_CAP_MONTHLY,
    ) -> None:
        self._uow_factory = uow_factory
        self._clock = clock
        self._borrowers = borrowers
        self._interest_cap = interest_cap

    # --- Limit policies ------------------------------------------------------------------

    def list_policies(self, actor: Actor) -> list[LimitPolicyView]:
        _require_any(actor, POLICY_READERS)
        with self._uow_factory() as uow:
            policy = uow.policies.get()
        return [] if policy is None else [LimitPolicyView.of(v) for v in policy.versions]

    def draft_policy(self, actor: Actor, command: DraftPolicy) -> LimitPolicyView:
        require_role(actor, Role.PRODUCT_MANAGER)

        def attempt(uow: UnitOfWork) -> _Outcome:
            terms = self._priced_terms(command.terms)
            policy = uow.policies.get() or LimitPolicy()
            draft = policy.draft(terms, author_id=actor.id, at=self._clock.now())
            uow.policies.save(policy)
            return self._policy_outcome(policy, draft)

        raw = self._run(
            f"credit.policy.draft:{actor.id}",
            command.idempotency_key,
            command.fingerprint(),
            attempt,
        )
        return LimitPolicyView.from_json(raw)

    def revise_policy(self, actor: Actor, command: RevisePolicy) -> LimitPolicyView:
        """Only the author edits their draft."""
        require_role(actor, Role.PRODUCT_MANAGER)

        def attempt(uow: UnitOfWork) -> _Outcome:
            terms = self._priced_terms(command.terms)
            policy = self._policy(uow, command.version)
            try:
                revised = policy.revise(
                    command.version, terms, editor_id=actor.id, at=self._clock.now()
                )
            except NotTheAuthor as error:
                raise PermissionDenied(str(error)) from error
            uow.policies.save(policy)
            return self._policy_outcome(policy, revised)

        raw = self._run(
            f"credit.policy.revise:{actor.id}",
            command.idempotency_key,
            command.fingerprint(),
            attempt,
        )
        return LimitPolicyView.from_json(raw)

    def publish_policy(self, actor: Actor, command: PublishPolicy) -> LimitPolicyView:
        """Maker-checker publication. Retires the previous version, and every borrower keeps
        their level index, priced by the new ladder (a `policy_change` history entry each)."""
        require_role(actor, Role.PRODUCT_APPROVER)

        def attempt(uow: UnitOfWork) -> _Outcome:
            policy = self._policy(uow, command.version)
            draft = policy.find(command.version)
            if draft is not None and draft.status is PolicyStatus.DRAFT:
                self._check_pricing(draft.terms)
            now = self._clock.now()
            published, retired = policy.publish(command.version, approver_id=actor.id, at=now)
            uow.policies.save(policy)
            events: list[DomainEvent] = []
            if retired is not None:
                for record in uow.limits.list_all():
                    record.remap(
                        retired.terms,
                        published.terms,
                        version=published.number,
                        actor_id=actor.id,
                        at=now,
                    )
                    uow.limits.update(record)
                    events.extend(record.pull_events())
            outcome = self._policy_outcome(policy, published)
            outcome.events.extend(events)
            return outcome

        raw = self._run(
            f"credit.policy.publish:{actor.id}",
            command.idempotency_key,
            command.fingerprint(),
            attempt,
        )
        return LimitPolicyView.from_json(raw)

    # --- Borrowing limits ----------------------------------------------------------------

    def my_limit(self, actor: Actor) -> BorrowingLimitView:
        require_role(actor, Role.BORROWER)
        return self._view(actor.id, staff=False)

    def borrower_limit(self, actor: Actor, borrower_id: str) -> BorrowingLimitView:
        """Staff view with the full history, newest first."""
        _require_any(actor, LIMIT_READERS)
        self._require_borrower(borrower_id)
        return self._view(borrower_id, staff=True)

    def adjust_limit(self, actor: Actor, command: AdjustLimit) -> BorrowingLimitView:
        """A credit manager sets a borrower's limit by hand; audited in the history."""
        require_role(actor, Role.CREDIT_MANAGER)
        self._require_borrower(command.borrower_id)
        if command.borrower_id == actor.id:
            raise PermissionDenied("staff cannot set their own borrowing limit")

        def attempt(uow: UnitOfWork) -> _Outcome:
            version = self._in_force(uow)
            ceiling = version.terms.levels[-1].limit
            try:
                limit = Money.of(command.limit, POLICY_CURRENCY)
            except InvalidMoney as error:
                raise InvalidLimit(str(error)) from error
            now = self._clock.now()
            record = self._record(uow, command.borrower_id, version.terms, now)
            record.adjust(
                limit,
                ceiling=ceiling,
                actor_id=actor.id,
                reason=command.reason,
                at=now,
                policy=version.terms,
            )
            return self._limit_outcome(uow, record, version)

        raw = self._run(
            f"credit.adjust:{actor.id}", command.idempotency_key, command.fingerprint(), attempt
        )
        return BorrowingLimitView.from_json(raw)

    def record_loan_closed(self, fact: LoanClosed) -> BorrowingLimitView:
        """Apply the ladder rules to a closed loan. Called by servicing once it exists.

        Idempotent per loan and outcome, so a redelivered fact never promotes twice.
        """

        def attempt(uow: UnitOfWork) -> _Outcome:
            version = self._in_force(uow)
            record = self._record(uow, fact.borrower_id, version.terms, fact.occurred_at)
            record.close_loan(fact, version.terms)
            return self._limit_outcome(uow, record, version)

        key = f"{fact.loan_id}:{fact.outcome.value}"
        raw = self._run("credit.loan_closed", key, key, attempt)
        return BorrowingLimitView.from_json(raw)

    def limit_facts(self, borrower_id: str) -> BorrowerLimitFacts | None:
        """Published contract for origination; None when no policy is in force."""
        try:
            view = self._view(borrower_id, staff=False)
        except NoLimitPolicy:
            return None
        return BorrowerLimitFacts(
            borrower_id=borrower_id,
            currency=view.currency,
            limit=view.limit,
            frozen=view.status == "frozen",
        )

    def my_loan_terms(self, actor: Actor) -> LoanTermsFacts:
        """The signed-in borrower's price and limit now; 503 when no priced levels are live."""
        require_role(actor, Role.BORROWER)
        facts = self.loan_terms(actor.id)
        if facts is None:
            raise NoLimitPolicy("loan prices are not set yet")
        return facts

    def loan_terms(self, borrower_id: str) -> LoanTermsFacts | None:
        """Published contract for origination (ADR 0032): what this borrower may borrow now and
        at what price, from their level in the policy in force. None when no priced policy is in
        force."""
        with self._uow_factory() as uow:
            policy = uow.policies.get()
            in_force = policy.in_force if policy is not None else None
            record = uow.limits.get(borrower_id)
        if in_force is None or not in_force.terms.priced:
            return None
        terms = in_force.terms
        level = terms.clamp(record.level if record is not None else terms.start_level)
        limit = record.limit(terms) if record is not None else terms.start_limit
        return _facts(in_force, level, limit, frozen=record is not None and record.frozen)

    def late_fee_percent(self, level: int) -> Decimal:
        """The late fee of `level` in the levels in force (ADR 0033); 0 when none is set."""
        with self._uow_factory() as uow:
            policy = uow.policies.get()
        in_force = policy.in_force if policy is not None else None
        if in_force is None:
            return Decimal(0)
        return in_force.terms.level(level).late_fee_percent or Decimal(0)

    def terms_at(self, version: int, level: int) -> LoanTermsFacts | None:
        """The price of one level in one published or retired version (for quotes under it)."""
        with self._uow_factory() as uow:
            policy = uow.policies.get()
        found = policy.find(version) if policy is not None else None
        if found is None or found.status is PolicyStatus.DRAFT or not found.terms.priced:
            return None
        if not 1 <= level <= found.terms.top_level:
            return None
        # The borrower's own limit is checked separately; a manual limit may exceed the level's.
        return _facts(found, level, found.terms.levels[-1].limit, frozen=False)

    # --- Internals -----------------------------------------------------------------------

    def _priced_terms(self, data: PolicyTermsInput) -> LimitPolicyTerms:
        terms = to_policy_terms(data)
        self._check_pricing(terms)
        return terms

    def _check_pricing(self, terms: LimitPolicyTerms) -> None:
        if not terms.priced:
            raise InvalidLimit(
                "set the interest rate and fee for every level, and the smallest loan amount"
            )
        for lv in terms.levels:
            rate = lv.monthly_interest_rate
            if rate is not None and rate > self._interest_cap:
                raise InvalidLimit(
                    f"level {lv.level} interest is above the legal cap of"
                    f" {self._interest_cap}% a month"
                )

    def _view(self, borrower_id: str, *, staff: bool) -> BorrowingLimitView:
        with self._uow_factory() as uow:
            version = self._in_force(uow)
            record = uow.limits.get(borrower_id)
        return BorrowingLimitView.of(borrower_id, record, version, staff=staff)

    def _require_borrower(self, borrower_id: str) -> None:
        if not self._borrowers.is_borrower(borrower_id):
            raise NotFound(f"borrower {borrower_id} not found")

    @staticmethod
    def _in_force(uow: UnitOfWork) -> PolicyVersion:
        policy = uow.policies.get()
        version = policy.in_force if policy is not None else None
        if version is None:
            raise NoLimitPolicy("no limit policy has been published yet")
        return version

    @staticmethod
    def _policy(uow: UnitOfWork, number: int) -> LimitPolicy:
        policy = uow.policies.get()
        if policy is None or policy.find(number) is None:
            raise NotFound(f"limit policy v{number} not found")
        return policy

    @staticmethod
    def _record(
        uow: UnitOfWork, borrower_id: str, terms: LimitPolicyTerms, at: datetime
    ) -> BorrowerLimit:
        record = uow.limits.get(borrower_id)
        if record is None:
            record = BorrowerLimit.start(borrower_id, terms, at)
            uow.limits.add(record)
        else:
            uow.limits.update(record)
        return record

    @staticmethod
    def _policy_outcome(policy: LimitPolicy, version: PolicyVersion) -> _Outcome:
        view = LimitPolicyView.of(version)
        return _Outcome(f"limit-policy/{version.number}", view.to_json(), policy.pull_events())

    @staticmethod
    def _limit_outcome(uow: UnitOfWork, record: BorrowerLimit, version: PolicyVersion) -> _Outcome:
        view = BorrowingLimitView.of(record.borrower_id, record, version, staff=False)
        return _Outcome(record.borrower_id, view.to_json(), record.pull_events())

    def _run(
        self, scope: str, key: str, fingerprint: str, attempt: Callable[[UnitOfWork], _Outcome]
    ) -> str:
        """Run `attempt` once per idempotency key; replays return the original response."""
        try:
            with self._uow_factory() as uow:
                replay = self._replay(uow, scope, key, fingerprint)
                if replay is not None:
                    return replay
                outcome = attempt(uow)
                uow.outbox.append(outcome.events)
                uow.idempotency.put(
                    scope,
                    key,
                    IdempotencyRecord(fingerprint, outcome.resource_id, outcome.response),
                )
                uow.commit()
                return outcome.response
        except IdempotencyConflict:
            raise
        except Conflict:
            with self._uow_factory() as uow:
                replay = self._replay(uow, scope, key, fingerprint)
            if replay is None:
                raise
            return replay

    @staticmethod
    def _replay(uow: UnitOfWork, scope: str, key: str, fingerprint: str) -> str | None:
        record = uow.idempotency.get(scope, key)
        if record is None:
            return None
        if record.fingerprint != fingerprint:
            raise IdempotencyConflict("idempotency key was already used for a different request")
        return record.response


def _decimal(value: str | None, what: str) -> Decimal | None:
    if value is None or value == "":
        return None
    try:
        number = Decimal(value)
    except InvalidOperation:
        raise InvalidLimit(f"{what} is not a number") from None
    if not number.is_finite():
        raise InvalidLimit(f"{what} is not a number")
    return number


def to_policy_terms(data: PolicyTermsInput) -> LimitPolicyTerms:
    try:
        levels = tuple(
            LimitLevel(
                level=lv.level,
                limit=Money.of(lv.limit, POLICY_CURRENCY),
                monthly_interest_rate=_decimal(
                    lv.monthly_interest_rate, f"level {lv.level} interest"
                ),
                fee_percent=_decimal(lv.fee_percent, f"level {lv.level} fee"),
                late_fee_percent=_decimal(lv.late_fee_percent, f"level {lv.level} late fee"),
            )
            for lv in data.levels
        )
        minimum = Money.of(data.min_amount, POLICY_CURRENCY) if data.min_amount else None
    except InvalidMoney as error:
        raise InvalidLimit(str(error)) from error
    return LimitPolicyTerms(
        levels=levels,
        start_level=data.start_level,
        default_after_days=data.default_after_days,
        min_amount=minimum,
    )


def _facts(version: PolicyVersion, level: int, limit: Money, *, frozen: bool) -> LoanTermsFacts:
    lv = version.terms.level(level)
    minimum = version.terms.min_amount
    if lv.monthly_interest_rate is None or lv.fee_percent is None or minimum is None:
        raise ValueError("the policy version is not priced")
    return LoanTermsFacts(
        terms_id=f"level-{level}",
        policy_version=version.number,
        level=level,
        currency=POLICY_CURRENCY,
        min_amount=f"{minimum.amount:f}",
        max_amount=f"{limit.amount:f}",
        monthly_interest_rate=f"{lv.monthly_interest_rate:f}",
        fee_percent=f"{lv.fee_percent:f}",
        late_fee_percent=f"{(lv.late_fee_percent or Decimal(0)):f}",
        weeks=LOAN_WEEKS,
        frozen=frozen,
    )
