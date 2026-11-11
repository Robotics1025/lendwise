"""Use cases for loans after acceptance: payout, repayments and closing (ADR 0004, ADR 0010).

Provider calls never happen inside a database transaction. An attempt is committed first as
`pending`, then sent with its id as the provider reference, then the provider's answer is stored.
If the process stops in between, `process` asks the provider about the reference: one it never
saw is sent again (same reference, so the provider cannot pay twice), anything else is recorded.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime
from uuid import UUID, uuid4

from lending.servicing.application.contracts import DueLoanFacts
from lending.servicing.application.ports import (
    AcceptedOffer,
    AcceptedOffers,
    LoanOutcomes,
    MobileMoney,
    PayoutNumbers,
    UnitOfWork,
)
from lending.servicing.application.views import LoanView
from lending.servicing.domain.loan import (
    AttemptStatus,
    Instalment,
    InvalidLoan,
    Loan,
    LoanRepaid,
    LoanStatus,
    LoanTerms,
    PaymentAttempt,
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
from lending.shared.domain.money import InvalidMoney, Money

log = logging.getLogger(__name__)

LOAN_READERS = (Role.LOAN_OFFICER, Role.CREDIT_MANAGER, Role.OPERATIONS, Role.AUDITOR)
PAYOUT_RELEASERS = (Role.OPERATIONS,)
# Reminders read at most this many active loans per run; more needs a paged query.
ACTIVE_LOANS_SCANNED = 10_000


def _require_any(actor: Actor, roles: tuple[Role, ...]) -> None:
    if not any(actor.has(role) for role in roles):
        raise PermissionDenied(f"requires one of the roles {[r.value for r in roles]}")


@dataclass(frozen=True, slots=True)
class WorkDone:
    opened: int
    updated: int


def loan_terms(offer: AcceptedOffer) -> LoanTerms:
    c = offer.currency
    return LoanTerms(
        product_id=offer.product_id,
        principal=Money.of(offer.principal, c),
        amount_received=Money.of(offer.amount_received, c),
        fees=Money.of(offer.fees, c),
        total_interest=Money.of(offer.total_interest, c),
        total_repayable=Money.of(offer.total_repayable, c),
        accepted_at=datetime.fromisoformat(offer.accepted_at),
        instalments=tuple(
            Instalment(i.number, date.fromisoformat(i.due_date), Money.of(i.amount, c))
            for i in offer.instalments
        ),
    )


class ServicingService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        clock: Clock,
        offers: AcceptedOffers,
        numbers: PayoutNumbers,
        money: MobileMoney,
        outcomes: LoanOutcomes,
        payouts_enabled: bool,
    ) -> None:
        self._uow_factory = uow_factory
        self._clock = clock
        self._offers = offers
        self._numbers = numbers
        self._money = money
        self._outcomes = outcomes
        self._payouts_enabled = payouts_enabled

    @property
    def payouts_enabled(self) -> bool:
        return self._payouts_enabled

    # --- Borrower ------------------------------------------------------------------------

    def my_loans(self, actor: Actor) -> list[LoanView]:
        require_role(actor, Role.BORROWER)
        self.open_accepted(actor.id)
        with self._uow_factory() as uow:
            loans = uow.loans.for_borrower(actor.id)
        for loan in loans:
            if any(a.open for a in (*loan.payouts, *loan.repayments)):
                self.process(loan.id)
        with self._uow_factory() as uow:
            loans = uow.loans.for_borrower(actor.id)
        today = self._clock.now().date()
        return [LoanView.of(loan, today) for loan in loans]

    def my_loan(self, actor: Actor, loan_id: str) -> LoanView:
        require_role(actor, Role.BORROWER)
        loan = self._get_for(actor, loan_id)
        if any(a.open for a in (*loan.payouts, *loan.repayments)):
            self.process(loan.id)
            loan = self._get_for(actor, loan_id)
        return LoanView.of(loan, self._clock.now().date())

    def repay(self, actor: Actor, loan_id: str, amount: str, idempotency_key: str) -> LoanView:
        """Ask the provider to collect `amount` from the borrower's number (they approve it)."""
        require_role(actor, Role.BORROWER)
        scope = f"servicing.repay:{actor.id}"
        print_ = fingerprint({"loan_id": loan_id, "amount": amount})
        attempt_id = uuid4()

        def attempt(uow: UnitOfWork) -> tuple[Loan, PaymentAttempt]:
            loan = self._load(uow, loan_id)
            if loan.borrower_id != actor.id:
                raise NotFound(f"loan {loan_id} not found")
            try:
                money = Money.of(amount, loan.currency)
            except InvalidMoney as error:
                raise InvalidRequest(str(error)) from error
            payment = loan.start_repayment(attempt_id, money, loan.payout.msisdn, self._now())
            uow.loans.update(loan)
            return loan, payment

        replay = self._idempotent(scope, idempotency_key, print_, attempt)
        if replay is not None:
            return self.my_loan(actor, loan_id)
        self._call_provider(UUID(loan_id), attempt_id, "repayment")
        return self.my_loan(actor, loan_id)

    # --- Staff ---------------------------------------------------------------------------

    def list_loans(self, actor: Actor, status: str | None, limit: int = 100) -> list[LoanView]:
        _require_any(actor, LOAN_READERS)
        self.open_accepted(None)
        with self._uow_factory() as uow:
            loans = uow.loans.list(status, max(1, min(limit, 200)))
        today = self._clock.now().date()
        return [LoanView.of(loan, today) for loan in loans]

    def release_payout(self, actor: Actor, loan_id: str) -> LoanView:
        """Send a held payout, or try again after the provider said it failed."""
        _require_any(actor, PAYOUT_RELEASERS)
        if not self._payouts_enabled:
            raise InvalidRequest("payouts are switched off; a human must approve enabling them")
        payout_id = uuid4()
        with self._uow_factory() as uow:
            loan = self._load(uow, loan_id)
            released = loan.release_payout(payout_id, self._now())
            uow.loans.update(loan)
            uow.commit()
        self._call_provider(loan.id, released.id, "payout")
        with self._uow_factory() as uow:
            return LoanView.of(self._load(uow, loan_id), self._clock.now().date())

    # --- Contract for other contexts -------------------------------------------------------

    def due_facts(self, today: date) -> list[DueLoanFacts]:
        """Every active loan's next unpaid instalment as of `today` (for reminders)."""
        with self._uow_factory() as uow:
            loans = uow.loans.list(LoanStatus.ACTIVE.value, ACTIVE_LOANS_SCANNED)
        facts = []
        for loan in loans:
            upcoming = loan.next_instalment()
            if upcoming is None:
                continue
            facts.append(
                DueLoanFacts(
                    loan_id=str(loan.id),
                    borrower_id=loan.borrower_id,
                    currency=loan.currency,
                    instalment_number=upcoming.number,
                    due_date=upcoming.due_date.isoformat(),
                    amount_due=f"{loan.amount_due_by(upcoming.due_date).amount:f}",
                    days_overdue=loan.days_overdue(today),
                )
            )
        return facts

    # --- Background work -------------------------------------------------------------------

    def run_due_work(self) -> WorkDone:
        """Open loans for new acceptances and settle every payment still waiting."""
        opened = self.open_accepted(None)
        with self._uow_factory() as uow:
            waiting = uow.loans.with_open_payments()
        updated = sum(self.process(loan_id) for loan_id in waiting)
        return WorkDone(opened=opened, updated=updated)

    def open_accepted(self, borrower_id: str | None) -> int:
        """Open a loan for each accepted offer that has none; send its payout if enabled."""
        opened = 0
        for offer in self._offers.accepted(borrower_id):
            loan_id = UUID(offer.application_id)
            with self._uow_factory() as uow:
                if uow.loans.get(loan_id) is not None:
                    continue
            msisdn = self._numbers.number_for(offer.borrower_id)
            if msisdn is None:
                log.warning("loan %s waits: borrower has no proven number", loan_id)
                continue
            try:
                with self._uow_factory() as uow:
                    loan = Loan.open(
                        id=loan_id,
                        borrower_id=offer.borrower_id,
                        terms=loan_terms(offer),
                        payout_id=uuid4(),
                        msisdn=msisdn,
                        payouts_enabled=self._payouts_enabled,
                        at=self._now(),
                    )
                    uow.loans.add(loan)
                    uow.commit()
            except Conflict:
                continue  # another worker opened it first
            except InvalidLoan:
                log.exception("accepted offer %s cannot become a loan", loan_id)
                continue
            opened += 1
            if self._payouts_enabled:
                self._call_provider(loan_id, loan.payout.id, "payout")
        return opened

    def process(self, loan_id: UUID) -> int:
        """Ask the provider about every open payment on one loan; returns how many changed."""
        with self._uow_factory() as uow:
            loan = uow.loans.get(loan_id)
        if loan is None:
            return 0
        changed = 0
        for attempt in [a for a in (*loan.payouts, *loan.repayments) if a.open]:
            if attempt.status is AttemptStatus.HELD:
                continue
            try:
                status = self._money.status(str(attempt.id), attempt.kind)
            except Exception:
                log.exception("could not ask the provider about %s; will ask again", attempt.id)
                continue
            if status is None:
                status = self._send(attempt)  # never reached the provider: same reference again
            if status is not attempt.status:
                changed += self._record(loan_id, attempt.id, status)
        return changed

    # --- Internals -------------------------------------------------------------------------

    def _now(self) -> datetime:
        return self._clock.now()

    def _send(self, attempt: PaymentAttempt) -> AttemptStatus:
        reference = str(attempt.id)
        try:
            if attempt.kind == "payout":
                return self._money.send(reference, attempt.msisdn, attempt.amount)
            return self._money.collect(reference, attempt.msisdn, attempt.amount)
        except Exception:
            log.exception("mobile money call for %s gave no clear answer", reference)
            return AttemptStatus.UNKNOWN

    def _call_provider(self, loan_id: UUID, attempt_id: UUID, kind: str) -> None:
        with self._uow_factory() as uow:
            loan = self._load(uow, str(loan_id))
        attempt = loan.attempt(attempt_id)
        if attempt.kind != kind or not attempt.open:
            return
        self._record(loan_id, attempt_id, self._send(attempt))

    def _record(self, loan_id: UUID, attempt_id: UUID, status: AttemptStatus) -> int:
        """Store the provider's answer on a fresh copy of the loan."""
        try:
            with self._uow_factory() as uow:
                loan = self._load(uow, str(loan_id))
                attempt = loan.attempt(attempt_id)
                before = attempt.status
                if attempt.kind == "payout":
                    loan.payout_update(attempt_id, status, self._now())
                else:
                    loan.repayment_update(attempt_id, status, self._now())
                if attempt.status is before:
                    return 0
                events = loan.pull_events()
                uow.loans.update(loan)
                uow.outbox.append(events)
                uow.commit()
        except Conflict:
            return 0  # someone else recorded it; the next pass sees their result
        for event in events:
            if isinstance(event, LoanRepaid):
                self._tell_credit(event)
        return 1

    def _tell_credit(self, event: LoanRepaid) -> None:
        try:
            self._outcomes.loan_closed(
                str(event.loan_id), event.borrower_id, event.outcome.value, event.occurred_at
            )
        except Exception:
            log.exception("could not tell credit that loan %s closed", event.loan_id)

    def _get_for(self, actor: Actor, loan_id: str) -> Loan:
        with self._uow_factory() as uow:
            loan = self._load(uow, loan_id)
        if loan.borrower_id != actor.id:
            raise NotFound(f"loan {loan_id} not found")
        return loan

    @staticmethod
    def _load(uow: UnitOfWork, loan_id: str) -> Loan:
        try:
            key = UUID(loan_id)
        except ValueError:
            raise NotFound(f"loan {loan_id} not found") from None
        loan = uow.loans.get(key)
        if loan is None:
            raise NotFound(f"loan {loan_id} not found")
        return loan

    def _idempotent(
        self,
        scope: str,
        key: str,
        print_: str,
        attempt: Callable[[UnitOfWork], tuple[Loan, PaymentAttempt]],
    ) -> str | None:
        """Commit the attempt once per key. Returns the stored response on a replay, else None."""
        if not key:
            raise InvalidRequest("Idempotency-Key header is required")
        try:
            with self._uow_factory() as uow:
                replay = self._replay(uow, scope, key, print_)
                if replay is not None:
                    return replay
                loan, payment = attempt(uow)
                view = LoanView.of(loan, self._clock.now().date())
                uow.idempotency.put(
                    scope, key, IdempotencyRecord(print_, str(payment.id), view.to_json())
                )
                uow.commit()
                return None
        except IdempotencyConflict:
            raise
        except Conflict:
            with self._uow_factory() as uow:
                replay = self._replay(uow, scope, key, print_)
            if replay is None:
                raise
            return replay

    @staticmethod
    def _replay(uow: UnitOfWork, scope: str, key: str, print_: str) -> str | None:
        record = uow.idempotency.get(scope, key)
        if record is None:
            return None
        if record.fingerprint != print_:
            raise IdempotencyConflict("idempotency key was already used for a different request")
        return record.response
