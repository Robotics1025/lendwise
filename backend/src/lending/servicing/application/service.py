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
from datetime import date, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

from lending.servicing.application.contracts import DueLoanFacts
from lending.servicing.application.errors import CardCheckoutFailed, RepaymentTooSmall
from lending.servicing.application.ports import (
    AcceptedOffer,
    AcceptedOffers,
    CardCheckout,
    CardCustomer,
    CheckoutRefused,
    CheckoutUnavailable,
    LateFeePolicy,
    LoanOutcomes,
    MobileMoney,
    PayoutNumbers,
    UnitOfWork,
)
from lending.servicing.application.staff_views import (
    CollectionItemView,
    CollectionPage,
    LoanDetailView,
    PaymentPage,
    PortfolioView,
    StaffPaymentView,
    attempts_newest_first,
    staff_loan_view,
)
from lending.servicing.application.views import LoanView
from lending.servicing.domain.loan import (
    CARD,
    MOBILE_MONEY,
    PAYMENT_METHODS,
    AttemptStatus,
    Instalment,
    InvalidLoan,
    Loan,
    LoanRepaid,
    LoanStatus,
    LoanTerms,
    PaymentAttempt,
    RepaymentBelowMinimum,
)
from lending.shared.application.errors import (
    ApplicationError,
    Conflict,
    IdempotencyConflict,
    InvalidRequest,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.ports import Clock, IdempotencyRecord, fingerprint
from lending.shared.application.security import Actor, Role, require_role
from lending.shared.domain.calendar import KAMPALA, kampala_date
from lending.shared.domain.mobile_money import normalise_mobile_money_number
from lending.shared.domain.model import DomainError
from lending.shared.domain.money import InvalidMoney, Money

log = logging.getLogger(__name__)

LOAN_READERS = (Role.ADMIN, Role.AUDITOR)
PAYOUT_RELEASERS = (Role.ADMIN,)
RECONCILERS = (Role.ADMIN,)
# Staff who see whole mobile money numbers; everyone else sees the last three digits.
FULL_NUMBER_READERS = (Role.ADMIN,)
MAX_PAGE = 200
PAYMENT_KINDS = frozenset({"payout", "repayment"})
# Flutterwave asks for a name on the hosted page; no borrower's name is shared.
CARD_CUSTOMER_NAME = "LendWise borrower"
# Reminders read at most this many active loans per run; more needs a paged query.
ACTIVE_LOANS_SCANNED = 10_000
# ADR 0028: automatic prompts for a missed payment, days after it fell due and Kampala hours.
AUTO_COLLECT_DAYS = (1, 3, 7)
AUTO_COLLECT_HOURS = (9, 18)


def _require_any(actor: Actor, roles: tuple[Role, ...]) -> None:
    if not any(actor.has(role) for role in roles):
        raise PermissionDenied(f"requires one of the roles {[r.value for r in roles]}")


def _full_numbers(actor: Actor) -> bool:
    return any(actor.has(role) for role in FULL_NUMBER_READERS)


def _page(limit: int, offset: int) -> tuple[int, int]:
    if isinstance(limit, bool) or not 1 <= limit <= MAX_PAGE:
        raise InvalidRequest(f"limit must be between 1 and {MAX_PAGE}")
    if isinstance(offset, bool) or offset < 0:
        raise InvalidRequest("offset must not be negative")
    return limit, offset


@dataclass(frozen=True, slots=True)
class WorkDone:
    opened: int
    updated: int


def loan_terms(offer: AcceptedOffer, late_fee_percent: Decimal = Decimal(0)) -> LoanTerms:
    c = offer.currency
    return LoanTerms(
        late_fee_percent=late_fee_percent,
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
        cards: CardCheckout | None = None,
        test_numbers: frozenset[str] = frozenset(),
        auto_collect: bool = False,
        late_fees: LateFeePolicy | None = None,
    ) -> None:
        # ADR 0033: the late fee each new loan carries, from its level. None = no late fees.
        self._late_fees = late_fees
        # ADR 0028: prompt for a missed weekly payment on days 1, 3 and 7 after it fell due.
        self._auto_collect = auto_collect
        # Test numbers (LOAN_TEST_AUTO_APPROVE and LOAN_TEST_SIMULATE_PAYOUT) are paid out even
        # while payouts are off; `money` must then route them to a test provider. Testing only.
        self._test_numbers = frozenset(n.lstrip("+") for n in test_numbers)
        self._uow_factory = uow_factory
        self._clock = clock
        self._offers = offers
        self._numbers = numbers
        self._money = money
        self._outcomes = outcomes
        self._payouts_enabled = payouts_enabled
        self._cards = cards

    @property
    def payouts_enabled(self) -> bool:
        return self._payouts_enabled

    # --- Borrower ------------------------------------------------------------------------

    def has_open_loan(self, borrower_id: str) -> bool:
        """A loan still being paid out or repaid; origination allows one at a time (ADR 0018).

        Accepted offers become loans first, so a just-accepted offer counts too.
        """
        self.open_accepted(borrower_id)
        with self._uow_factory() as uow:
            loans = uow.loans.for_borrower(borrower_id)
        return any(loan.status in (LoanStatus.AWAITING_PAYOUT, LoanStatus.ACTIVE) for loan in loans)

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
        today = self._today()
        return [LoanView.of(loan, today) for loan in loans]

    def my_loan(self, actor: Actor, loan_id: str) -> LoanView:
        require_role(actor, Role.BORROWER)
        loan = self._get_for(actor, loan_id)
        if any(a.open for a in (*loan.payouts, *loan.repayments)):
            self.process(loan.id)
            loan = self._get_for(actor, loan_id)
        return LoanView.of(loan, self._today())

    def repay(
        self,
        actor: Actor,
        loan_id: str,
        amount: str,
        idempotency_key: str,
        pay_from: str | None = None,
        method: str = MOBILE_MONEY,
    ) -> LoanView:
        """Ask the provider to collect `amount`.

        Mobile money: the payer approves it on their phone. The collection goes to `pay_from`
        when given (any MTN or Airtel number: its holder approves with their own PIN),
        otherwise to the number the loan was paid out to.

        Card (ADR 0017): the attempt is committed first, then the provider makes a hosted
        checkout page whose link is returned on the payment. Card numbers never reach us. If
        no page can be made, `CardCheckoutFailed` (502) is raised; nothing was paid.
        """
        require_role(actor, Role.BORROWER)
        if method not in PAYMENT_METHODS:
            raise InvalidRequest(f"method must be one of {sorted(PAYMENT_METHODS)}")
        if method == CARD and pay_from is not None:
            raise InvalidRequest("pay_from is only allowed with mobile_money")
        number = None if pay_from is None else normalise_mobile_money_number(pay_from)
        scope = f"servicing.repay:{actor.id}"
        request: dict[str, str] = {"loan_id": loan_id, "amount": amount}
        if number is not None:
            request["pay_from"] = number
        if method == CARD:
            request["method"] = CARD
        print_ = fingerprint(request)
        attempt_id = uuid4()

        def attempt(uow: UnitOfWork) -> tuple[Loan, PaymentAttempt]:
            loan = self._load(uow, loan_id)
            if loan.borrower_id != actor.id:
                raise NotFound(f"loan {loan_id} not found")
            try:
                money = Money.of(amount, loan.currency)
            except InvalidMoney as error:
                raise InvalidRequest(str(error)) from error
            msisdn = "" if method == CARD else loan.payout.msisdn if number is None else number
            try:
                payment = loan.start_repayment(attempt_id, money, msisdn, self._now(), method)
            except RepaymentBelowMinimum as error:
                raise RepaymentTooSmall(str(error), minimum=f"{error.minimum.amount:f}") from None
            uow.loans.update(loan)
            return loan, payment

        replay = self._idempotent(scope, idempotency_key, print_, attempt)
        if replay is not None:
            return self.my_loan(actor, loan_id)
        if method == CARD:
            if not self._start_checkout(UUID(loan_id), attempt_id):
                raise CardCheckoutFailed(
                    "card payment could not be started; nothing was paid. Try again later."
                )
            return self.my_loan(actor, loan_id)
        self._call_provider(UUID(loan_id), attempt_id, "repayment")
        return self.my_loan(actor, loan_id)

    def card_returned(self, reference: str) -> bool:
        """The borrower came back from the hosted card page. Asks the provider at once.

        Never trusts what the return link says: only the provider's answer counts. True when
        the card repayment `reference` is confirmed.
        """
        try:
            payment_id = UUID(reference)
        except ValueError:
            return False
        with self._uow_factory() as uow:
            loan_id = uow.loans.with_repayment(payment_id)
        if loan_id is None:
            return False
        self.process(loan_id)
        with self._uow_factory() as uow:
            loan = self._load(uow, str(loan_id))
        attempt = loan.attempt(payment_id)
        return attempt.method == CARD and attempt.status is AttemptStatus.SUCCEEDED

    # --- Staff ---------------------------------------------------------------------------

    def list_loans(
        self,
        actor: Actor,
        status: str | None,
        limit: int = 100,
        borrower_id: str | None = None,
    ) -> list[LoanView]:
        _require_any(actor, LOAN_READERS)
        self.open_accepted(None)
        with self._uow_factory() as uow:
            loans = uow.loans.list(status, max(1, min(limit, MAX_PAGE)), borrower_id)
        today = self._today()
        full = _full_numbers(actor)
        return [staff_loan_view(loan, today, full_numbers=full) for loan in loans]

    def loan_detail(self, actor: Actor, loan_id: str) -> LoanDetailView:
        """One loan with every payment attempt and journal entry. Reads only; asks no provider."""
        _require_any(actor, LOAN_READERS)
        with self._uow_factory() as uow:
            loan = self._load(uow, loan_id)
        return LoanDetailView.of(loan, self._today(), full_numbers=_full_numbers(actor))

    def list_payments(
        self,
        actor: Actor,
        *,
        status: str | None = None,
        kind: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> PaymentPage:
        """Payment attempts across every loan, newest first."""
        _require_any(actor, LOAN_READERS)
        if status is not None and status not in {s.value for s in AttemptStatus}:
            raise InvalidRequest(f"unknown payment status {status!r}")
        if kind is not None and kind not in PAYMENT_KINDS:
            raise InvalidRequest(f"kind must be one of {sorted(PAYMENT_KINDS)}")
        limit, offset = _page(limit, offset)
        with self._uow_factory() as uow:
            loans = uow.loans.all_loans()
        found = sorted(
            (
                (loan, attempt)
                for loan in loans
                for attempt in attempts_newest_first(loan)
                if (status is None or attempt.status.value == status)
                and (kind is None or attempt.kind == kind)
            ),
            key=lambda pair: (pair[1].created_at, str(pair[1].id)),
            reverse=True,
        )
        full = _full_numbers(actor)
        items = tuple(
            StaffPaymentView.of(loan, attempt, full_numbers=full)
            for loan, attempt in found[offset : offset + limit]
        )
        more = offset + limit < len(found)
        return PaymentPage(items=items, next_offset=offset + limit if more else None)

    def collections(self, actor: Actor, *, limit: int = 50, offset: int = 0) -> CollectionPage:
        """Active loans with money overdue, most days overdue first."""
        _require_any(actor, LOAN_READERS)
        limit, offset = _page(limit, offset)
        today = self._today()
        with self._uow_factory() as uow:
            active = uow.loans.all_loans(LoanStatus.ACTIVE.value)
        overdue = sorted(
            (loan for loan in active if loan.days_overdue(today) > 0),
            key=lambda loan: (-loan.days_overdue(today), str(loan.id)),
        )
        full = _full_numbers(actor)
        items = tuple(
            CollectionItemView.of(loan, today, full_numbers=full)
            for loan in overdue[offset : offset + limit]
        )
        more = offset + limit < len(overdue)
        return CollectionPage(items=items, next_offset=offset + limit if more else None)

    def portfolio(self, actor: Actor) -> PortfolioView:
        _require_any(actor, LOAN_READERS)
        with self._uow_factory() as uow:
            loans = uow.loans.all_loans()
        return PortfolioView.of(loans, self._today())

    def reconcile_payment(self, actor: Actor, loan_id: str, payment_id: str) -> LoanDetailView:
        """Ask the provider again about the loan's open payments (never a blind resend).

        A reference the provider never saw is sent again under the same reference, so the
        provider cannot move the money twice (see `process`).
        """
        _require_any(actor, RECONCILERS)
        with self._uow_factory() as uow:
            loan = self._load(uow, loan_id)
        try:
            loan.attempt(UUID(payment_id))
        except (ValueError, InvalidLoan):
            raise NotFound(f"payment {payment_id} not found on loan {loan_id}") from None
        self.process(loan.id)
        return self.loan_detail(actor, loan_id)

    def release_payout(self, actor: Actor, loan_id: str) -> LoanView:
        """Send a held payout, or try again after the provider said it failed."""
        _require_any(actor, PAYOUT_RELEASERS)
        payout_id = uuid4()
        with self._uow_factory() as uow:
            loan = self._load(uow, loan_id)
            if not self._payouts_on(loan.payout.msisdn):
                raise InvalidRequest("payouts are switched off; a human must approve enabling them")
            released = loan.release_payout(payout_id, self._now())
            uow.loans.update(loan)
            uow.commit()
        self._call_provider(loan.id, released.id, "payout")
        with self._uow_factory() as uow:
            return LoanView.of(self._load(uow, loan_id), self._today())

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
        self.release_test_payouts()
        self.collect_missed_payments()
        self.charge_late_fees()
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
                        terms=loan_terms(offer, self._late_fee_for(offer.product_id)),
                        payout_id=uuid4(),
                        msisdn=msisdn,
                        payouts_enabled=self._payouts_on(msisdn),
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
            if self._payouts_on(msisdn):
                self._call_provider(loan_id, loan.payout.id, "payout")
        return opened

    def _late_fee_for(self, product_id: str) -> Decimal:
        if self._late_fees is None:
            return Decimal(0)
        try:
            return self._late_fees.percent_for(product_id)
        except Exception:  # a pricing lookup failure must never stop a loan opening
            log.exception("late fee for %s could not be read; the loan has none", product_id)
            return Decimal(0)

    def charge_late_fees(self) -> int:
        """Charge the late fee for every missed weekly payment on active loans (ADR 0033).

        Once per missed payment, the day after it fell due (Kampala). Returns fees charged.
        """
        today = self._today()
        charged = 0
        with self._uow_factory() as uow:
            active = uow.loans.all_loans(LoanStatus.ACTIVE.value)
        for found in active:
            if found.terms.late_fee_percent <= 0 or found.days_overdue(today) <= 0:
                continue
            try:
                with self._uow_factory() as uow:
                    loan = uow.loans.get(found.id)
                    if loan is None:
                        continue
                    n = loan.charge_late_fees(today, self._now())
                    if n:
                        uow.loans.update(loan)
                        uow.commit()
                        charged += n
            except Conflict:
                continue  # changed meanwhile; the next run charges it
        return charged

    def collect_missed_payments(self) -> int:
        """Send a mobile money prompt for what is overdue on each active loan (ADR 0028).

        On days AUTO_COLLECT_DAYS after a payment fell due, once a day, between
        AUTO_COLLECT_HOURS Kampala time, to the number the loan was paid out to, for the
        amount overdue. Skipped while another repayment is waiting. Returns prompts sent.
        """
        if not self._auto_collect:
            return 0
        local_hour = self._now().astimezone(KAMPALA).hour
        if not AUTO_COLLECT_HOURS[0] <= local_hour < AUTO_COLLECT_HOURS[1]:
            return 0
        today = self._today()
        with self._uow_factory() as uow:
            loans = uow.loans.list(LoanStatus.ACTIVE.value, ACTIVE_LOANS_SCANNED)
        sent = 0
        for loan in loans:
            if loan.days_overdue(today) not in AUTO_COLLECT_DAYS or loan.open_repayment:
                continue
            due = loan.amount_due_by(today - timedelta(days=1))
            if due.amount <= 0:
                continue
            attempt_id = uuid4()
            amount = min(due, loan.balance)

            def start(
                uow: UnitOfWork,
                loan_id: UUID = loan.id,
                attempt_id: UUID = attempt_id,
                amount: Money = amount,
            ) -> tuple[Loan, PaymentAttempt]:
                fresh = self._load(uow, str(loan_id))
                payment = fresh.start_repayment(
                    attempt_id, amount, fresh.payout.msisdn, self._now()
                )
                uow.loans.update(fresh)
                return fresh, payment

            key = f"{loan.id}:{today.isoformat()}"
            try:
                replay = self._idempotent(
                    "servicing.auto_collect",
                    key,
                    fingerprint({"loan_id": str(loan.id), "day": key}),
                    start,
                )
            except (DomainError, ApplicationError):
                log.exception("could not prompt for the missed payment on loan %s", loan.id)
                continue
            if replay is not None:
                continue
            self._call_provider(loan.id, attempt_id, "repayment")
            sent += 1
        return sent

    def _payouts_on(self, msisdn: str) -> bool:
        return self._payouts_enabled or msisdn.lstrip("+") in self._test_numbers

    def release_test_payouts(self) -> int:
        """Send payouts held for test numbers (LOAN_TEST_AUTO_APPROVE and
        LOAN_TEST_SIMULATE_PAYOUT); returns how many."""
        if not self._test_numbers:
            return 0
        with self._uow_factory() as uow:
            loans = uow.loans.list(LoanStatus.AWAITING_PAYOUT.value, ACTIVE_LOANS_SCANNED)
        released = 0
        for loan in loans:
            payout = loan.payout
            if payout.status is not AttemptStatus.HELD or not self._payouts_on(payout.msisdn):
                continue
            with self._uow_factory() as uow:
                fresh = self._load(uow, str(loan.id))
                attempt = fresh.release_payout(uuid4(), self._now())
                uow.loans.update(fresh)
                uow.commit()
            self._call_provider(fresh.id, attempt.id, "payout")
            released += 1
        return released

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
            if attempt.method == CARD:
                changed += self._check_card(loan_id, attempt)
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

    def _today(self) -> date:
        return kampala_date(self._clock.now())

    def _send(self, attempt: PaymentAttempt) -> AttemptStatus:
        reference = str(attempt.id)
        try:
            if attempt.kind == "payout":
                return self._money.send(reference, attempt.msisdn, attempt.amount)
            return self._money.collect(reference, attempt.msisdn, attempt.amount)
        except Exception:
            log.exception("mobile money call for %s gave no clear answer", reference)
            return AttemptStatus.UNKNOWN

    def _start_checkout(self, loan_id: UUID, attempt_id: UUID) -> bool:
        """Ask the provider for the hosted card page; True when the attempt has its link."""
        with self._uow_factory() as uow:
            loan = self._load(uow, str(loan_id))
        attempt = loan.attempt(attempt_id)
        if attempt.checkout_url is not None:
            return True
        if not attempt.open:
            return False
        customer = CardCustomer(name=CARD_CUSTOMER_NAME, phone=loan.payout.msisdn)
        try:
            if self._cards is None:
                raise CheckoutUnavailable("no card provider is configured")
            url = self._cards.start(str(attempt.id), attempt.amount, customer)
        except CheckoutUnavailable:
            log.warning("card payment %s refused: no card provider is configured", attempt.id)
            self._record(loan_id, attempt_id, AttemptStatus.FAILED, "card payments unavailable")
            return False
        except CheckoutRefused:
            log.warning("the provider refused card checkout %s", attempt.id)
            self._record(loan_id, attempt_id, AttemptStatus.FAILED, "checkout refused")
            return False
        except Exception:
            log.exception("card checkout %s gave no clear answer; will ask again", attempt.id)
            self._record(loan_id, attempt_id, AttemptStatus.UNKNOWN)
            return False
        try:
            with self._uow_factory() as uow:
                loan = self._load(uow, str(loan_id))
                loan.checkout_ready(attempt_id, url, self._now())
                uow.loans.update(loan)
                uow.commit()
        except Conflict:
            with self._uow_factory() as uow:
                loan = self._load(uow, str(loan_id))
            return loan.attempt(attempt_id).checkout_url is not None
        return True

    def _check_card(self, loan_id: UUID, attempt: PaymentAttempt) -> int:
        """Ask the provider about one open card repayment and record what it says.

        Credits only the exact amount and currency we asked for; anything else is failed and
        flagged. A checkout unpaid 30 minutes after it was made is failed ("checkout expired").
        """
        if self._cards is None:
            return 0
        try:
            status, reported = self._cards.status(str(attempt.id))
        except Exception:
            log.exception("could not ask the provider about card payment %s", attempt.id)
            return 0
        if status is AttemptStatus.SUCCEEDED and reported != attempt.amount:
            log.error(
                "card payment %s: provider reported %s, expected %s; not credited",
                attempt.id,
                reported,
                attempt.amount,
            )
            return self._record(loan_id, attempt.id, status, "amount mismatch", flag=True)
        if status in (AttemptStatus.SUCCEEDED, AttemptStatus.FAILED):
            return self._record(loan_id, attempt.id, status)
        if attempt.checkout_expired(self._now()):
            return self._record(loan_id, attempt.id, AttemptStatus.FAILED, "checkout expired")
        return 0  # still waiting for the borrower (or, with no page made, for expiry)

    def _call_provider(self, loan_id: UUID, attempt_id: UUID, kind: str) -> None:
        with self._uow_factory() as uow:
            loan = self._load(uow, str(loan_id))
        attempt = loan.attempt(attempt_id)
        if attempt.kind != kind or not attempt.open:
            return
        self._record(loan_id, attempt_id, self._send(attempt))

    def _record(
        self,
        loan_id: UUID,
        attempt_id: UUID,
        status: AttemptStatus,
        reason: str | None = None,
        *,
        flag: bool = False,
    ) -> int:
        """Store the provider's answer on a fresh copy of the loan.

        `flag` fails the repayment as one we cannot credit, with `reason` (RepaymentFlagged).
        """
        try:
            with self._uow_factory() as uow:
                loan = self._load(uow, str(loan_id))
                attempt = loan.attempt(attempt_id)
                before = attempt.status
                if attempt.kind == "payout":
                    loan.payout_update(attempt_id, status, self._now())
                elif flag:
                    loan.flag_repayment(attempt_id, reason or "flagged", self._now())
                else:
                    loan.repayment_update(attempt_id, status, self._now(), reason)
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
                view = LoanView.of(loan, self._today())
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
