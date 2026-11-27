"""Use cases for quoting, submitting, assigning, deciding and accepting loan applications."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import asdict
from datetime import datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

from lending.origination.application.commands import (
    AcceptOffer,
    AssignApplication,
    DecideApplication,
    QuoteLoan,
    SubmitApplication,
)
from lending.origination.application.contracts import (
    AcceptedOfferFacts,
    ExpiringOfferFacts,
    InstalmentFacts,
)
from lending.origination.application.errors import (
    AmountAboveLimit,
    AssigneeCannotReview,
    AssigneeInactive,
    AssigneeNotFound,
    BorrowingFrozen,
    IdentityNotSubmitted,
    IdentityNotVerified,
    LimitCurrencyMismatch,
    LimitsUnavailable,
    LoanInProgress,
    PhoneNotVerified,
    PricingChanged,
    TermNotOffered,
)
from lending.origination.application.ports import (
    BorrowerIdentities,
    BorrowerIdentity,
    BorrowerLimit,
    BorrowingLimits,
    OpenLoans,
    ProductCatalog,
    StaffDirectory,
    UnitOfWork,
)
from lending.origination.application.queries import (
    METRICS_WINDOW_DAYS,
    ApplicationFilter,
    activity_item,
    check_limit,
    compute_metrics,
)
from lending.origination.application.settings import OriginationSettings
from lending.origination.application.views import (
    ActivityItemView,
    ApplicationPage,
    ApplicationView,
    MetricsView,
    QuoteView,
    ReasonCodeView,
)
from lending.origination.domain.applicant import ApplicantProfile
from lending.origination.domain.loan_application import (
    ApplicationStatus,
    DecisionOutcome,
    InvalidApplication,
    LoanApplication,
    ProductTerms,
)
from lending.origination.domain.product_terms import TermNotAllowed
from lending.origination.domain.quote import compute_quote
from lending.origination.domain.reason_codes import ReasonCodeCatalog
from lending.origination.domain.sla import business_deadline
from lending.shared.application.errors import (
    ApplicationError,
    Conflict,
    IdempotencyConflict,
    InvalidRequest,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.ports import Clock, IdempotencyRecord
from lending.shared.application.security import Actor, Role, require_role
from lending.shared.domain.model import DomainError
from lending.shared.domain.money import Money

# Staff who may read applications; deciding and assigning need one of DECIDER_ROLES.
STAFF_ROLES = (Role.LOAN_OFFICER, Role.CREDIT_MANAGER, Role.AUDITOR)
DECIDER_ROLES = (Role.LOAN_OFFICER, Role.CREDIT_MANAGER)

# The system decider for test numbers (LOAN_TEST_AUTO_APPROVE) and its approve reason code.
TEST_AUTO_APPROVER = Actor(id="system:test-auto-approve", roles=frozenset({Role.LOAN_OFFICER}))
TEST_AUTO_APPROVE_CODE = "A01"


@contextmanager
def _term_errors() -> Iterator[None]:
    """Report a term the product does not offer as `422 term_not_allowed` (ADR 0007)."""
    try:
        yield
    except TermNotAllowed as error:
        raise TermNotOffered(str(error)) from error


def is_staff(actor: Actor) -> bool:
    return any(actor.has(role) for role in STAFF_ROLES)


def require_any_role(actor: Actor, roles: tuple[Role, ...]) -> None:
    if not any(actor.has(role) for role in roles):
        raise PermissionDenied(f"requires one of the roles {[r.value for r in roles]}")


class OriginationService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        catalog: ProductCatalog,
        clock: Clock,
        settings: OriginationSettings,
        reason_codes: ReasonCodeCatalog,
        identities: BorrowerIdentities,
        limits: BorrowingLimits,
        staff: StaffDirectory,
        open_loans: OpenLoans | None = None,
        one_loan_at_a_time: bool = True,
        new_id: Callable[[], UUID] = uuid4,
        test_auto_approve: frozenset[str] = frozenset(),
    ) -> None:
        # Test numbers whose applications are approved automatically (LOAN_TEST_AUTO_APPROVE).
        # Testing only; must be empty in production.
        self._test_numbers = frozenset(n.lstrip("+") for n in test_auto_approve)
        self._uow_factory = uow_factory
        self._staff = staff
        self._open_loans = open_loans
        # Off only for the demo seed, which shows one application in every status.
        self._one_at_a_time = one_loan_at_a_time
        self._identities = identities
        self._limits = limits
        self._catalog = catalog
        self._clock = clock
        self._settings = settings
        self._reason_codes = reason_codes
        self._new_id = new_id

    # --- Public --------------------------------------------------------------------------

    def quote(self, command: QuoteLoan) -> QuoteView:
        """Public, non-binding price; the same calculation later prices the binding offer."""
        terms = self._terms(command.product_id, command.product_version)
        now = self._clock.now()
        with _term_errors():
            quote = compute_quote(
                terms,
                Money.of(command.amount, terms.currency),
                command.term,
                now.astimezone(self._settings.timezone).date(),
                term_unit=command.term_unit,
                quoted_at=now,
            )
        return QuoteView.of(quote)

    # --- Borrower commands ---------------------------------------------------------------

    def submit(self, actor: Actor, command: SubmitApplication) -> ApplicationView:
        require_role(actor, Role.BORROWER)
        if command.borrower_id != actor.id:
            raise PermissionDenied("borrowers may only apply for themselves")

        def attempt(uow: UnitOfWork) -> LoanApplication:
            identity = self._submitted_identity(actor.id)
            terms = self._terms(command.product_id, command.product_version)
            now = self._clock.now()
            fields: dict[str, object] = {
                **asdict(command.applicant),
                "nin": identity.nin,
                "date_of_birth": identity.date_of_birth,
                "mobile_money_number": identity.mobile_money_number,
            }
            profile = ApplicantProfile.parse(fields, currency=terms.currency)
            if self._one_at_a_time:
                self._check_one_at_a_time(uow, actor.id, now)
            current = self._check_limit(actor.id, Money.of(command.amount, command.currency))
            if current.terms_id is not None and (
                command.product_id != current.terms_id
                or command.product_version != current.terms_version
            ):
                raise PricingChanged(
                    "your level or its prices changed since you opened the app; check the new"
                    " terms and apply again"
                )
            with _term_errors():
                application = LoanApplication.submit(
                    id=self._new_id(),
                    borrower_id=command.borrower_id,
                    terms=terms,
                    amount=Money.of(command.amount, command.currency),
                    term=command.term,
                    term_unit=command.term_unit,
                    submitted_at=now,
                    submitted_on=now.astimezone(self._settings.timezone).date(),
                    applicant=profile,
                    sla_due_at=business_deadline(
                        now, self._settings.sla_business_hours, self._settings.calendar
                    ),
                )
            uow.applications.add(application)
            return application

        view = self._run_idempotent(f"origination.submit:{actor.id}", command, attempt, staff=False)
        if self._test_numbers:
            self.auto_approve_test_numbers()
        return view

    def accept_offer(self, actor: Actor, command: AcceptOffer) -> ApplicationView:
        """The applicant accepts the binding offer exactly as shown (spec §11a.2)."""
        require_role(actor, Role.BORROWER)

        def attempt(uow: UnitOfWork) -> LoanApplication:
            application = self._load(uow, command.application_id)
            if application.borrower_id != actor.id:
                # Same answer as a missing id, so other borrowers' ids cannot be probed.
                raise NotFound(f"application {command.application_id} not found")
            try:
                total = Money.of(command.quote_total_repayable, application.amount.currency)
            except DomainError:
                raise InvalidApplication("quote_total_repayable is not a valid amount") from None
            application.accept_offer(
                borrower_id=actor.id,
                total_repayable=total,
                confirmation_text=command.confirmation_text,
                at=self._clock.now(),
            )
            uow.applications.update(application)
            return application

        return self._run_idempotent(f"origination.accept:{actor.id}", command, attempt, staff=False)

    # --- Published contract -----------------------------------------------------------------

    def accepted_offers(self, borrower_id: str | None = None) -> list[AcceptedOfferFacts]:
        """Every accepted offer (one borrower's when given), for servicing to open loans from."""
        found: list[AcceptedOfferFacts] = []
        cursor: str | None = None
        query = ApplicationFilter(borrower_id=borrower_id, statuses=("offer_accepted",))
        while True:
            with self._uow_factory() as uow:
                items, cursor = uow.queries.list(query, cursor, 100)
            found.extend(f for f in (accepted_offer_facts(a) for a in items) if f is not None)
            if cursor is None:
                return found

    def offers_expiring(self, now: datetime, cutoff: datetime) -> list[ExpiringOfferFacts]:
        """Approved offers still open at `now` that expire by `cutoff` (for reminders)."""
        with self._uow_factory() as uow:
            due = uow.queries.offers_due(cutoff)
            found = [uow.applications.get(application_id) for application_id in due]
        return [
            ExpiringOfferFacts(
                application_id=str(a.id),
                borrower_id=a.borrower_id,
                amount=f"{a.amount.amount:f}",
                currency=a.amount.currency,
                expires_at=a.offer.expires_at.isoformat(),
            )
            for a in found
            if a is not None and a.offer is not None and a.offer.expires_at > now
        ]

    def auto_approve_test_numbers(self) -> int:
        """Approve open applications from the test numbers in LOAN_TEST_AUTO_APPROVE.

        Runs as a system decider through the normal decision path, so the identity, limit and
        pricing checks, the offer and the LoanApproved event are the same as for staff. Returns
        how many were approved. A no-op when no test numbers are configured.
        """
        if not self._test_numbers:
            return 0
        with self._uow_factory() as uow:
            items, _ = uow.queries.list(
                ApplicationFilter(
                    statuses=(ApplicationStatus.SUBMITTED.value, ApplicationStatus.IN_REVIEW.value)
                ),
                None,
                100,
            )
        approved = 0
        for application in items:
            identity = self._identities.get(application.borrower_id)
            number = (identity.mobile_money_number or "") if identity else ""
            if number.lstrip("+") not in self._test_numbers:
                continue
            try:
                self.decide(
                    TEST_AUTO_APPROVER,
                    DecideApplication(
                        idempotency_key=f"test-auto-approve:{application.id}",
                        application_id=str(application.id),
                        outcome=DecisionOutcome.APPROVE.value,
                        reason_codes=(TEST_AUTO_APPROVE_CODE,),
                        note="Approved automatically: test number (LOAN_TEST_AUTO_APPROVE).",
                    ),
                )
                approved += 1
            except (DomainError, ApplicationError):
                # Not approvable (identity, limit, already decided): it stays with staff.
                continue
        return approved

    # --- Staff commands ------------------------------------------------------------------

    def assign(self, actor: Actor, command: AssignApplication) -> ApplicationView:
        """Officers take applications for themselves; credit managers assign anyone."""
        require_any_role(actor, DECIDER_ROLES)
        if not actor.has(Role.CREDIT_MANAGER) and command.assignee_id != actor.id:
            raise PermissionDenied("loan officers may only assign applications to themselves")

        def attempt(uow: UnitOfWork) -> LoanApplication:
            self._check_assignee(command.assignee_id)
            application = self._load(uow, command.application_id)
            application.assign(command.assignee_id, at=self._clock.now(), assigned_by=actor.id)
            uow.applications.update(application)
            return application

        return self._run_idempotent(f"origination.assign:{actor.id}", command, attempt, staff=True)

    def decide(self, actor: Actor, command: DecideApplication) -> ApplicationView:
        """Record a human decision (ADR 0005). Approval issues a binding offer."""
        require_any_role(actor, DECIDER_ROLES)

        def attempt(uow: UnitOfWork) -> LoanApplication:
            try:
                outcome = DecisionOutcome(command.outcome)
            except ValueError:
                raise InvalidApplication(f"unknown outcome {command.outcome!r}") from None
            codes = self._reason_codes.check(outcome.value, command.reason_codes)
            application = self._load(uow, command.application_id)
            now = self._clock.now()
            if outcome is DecisionOutcome.APPROVE:
                identity = self._identities.get(application.borrower_id)
                if identity is None or not identity.verified:
                    raise IdentityNotVerified(
                        "the borrower's identity must be verified before approval"
                    )
                self._check_limit(application.borrower_id, application.amount, staff=True)
                # Priced on the version the borrower applied under, even if since superseded.
                quote = compute_quote(
                    self._terms(application.product_id, application.product_version),
                    application.amount,
                    application.term,
                    now.astimezone(self._settings.timezone).date(),
                    term_unit=application.term_unit,
                    quoted_at=now,
                    require_open=False,
                )
                application.approve(
                    actor_id=actor.id,
                    reason_codes=codes,
                    note=command.note,
                    decided_at=now,
                    offer_quote=quote,
                    offer_expires_at=now + timedelta(days=self._settings.offer_validity_days),
                )
            else:
                application.reject(
                    actor_id=actor.id, reason_codes=codes, note=command.note, decided_at=now
                )
            uow.applications.update(application)
            return application

        return self._run_idempotent(f"origination.decide:{actor.id}", command, attempt, staff=True)

    # --- Queries -------------------------------------------------------------------------

    def get(self, actor: Actor, application_id: str) -> ApplicationView:
        """Staff see staff fields; the applicant sees the borrower view of their own application.

        Someone who is both staff and the applicant always gets the borrower view of it.
        """
        if not (is_staff(actor) or actor.has(Role.BORROWER)):
            raise PermissionDenied("not allowed to view loan applications")
        with self._uow_factory() as uow:
            application = self._load(uow, application_id)
        if application.borrower_id == actor.id:
            return ApplicationView.of(application, staff=False)
        if not is_staff(actor):
            # Same response as a missing id, so other borrowers' ids cannot be probed.
            raise NotFound(f"application {application_id} not found")
        return ApplicationView.of(application, staff=True)

    def list_mine(self, actor: Actor, *, cursor: str | None, limit: int) -> ApplicationPage:
        """The borrower's own applications, newest first. Items omit the applicant profile."""
        require_role(actor, Role.BORROWER)
        filter = ApplicationFilter(borrower_id=actor.id)
        with self._uow_factory() as uow:
            items, next_cursor = uow.queries.list(filter, cursor, check_limit(limit))
        views = (ApplicationView.of(a, staff=False, include_applicant=False) for a in items)
        return ApplicationPage(items=tuple(views), next_cursor=next_cursor)

    def list_applications(
        self,
        actor: Actor,
        *,
        statuses: tuple[str, ...],
        assignee: str | None,
        cursor: str | None,
        limit: int,
    ) -> ApplicationPage:
        """Staff queue. `assignee="me"` means the caller."""
        require_any_role(actor, STAFF_ROLES)
        known = {s.value for s in ApplicationStatus}
        unknown = sorted(set(statuses) - known)
        if unknown:
            raise InvalidRequest(f"unknown status filter {unknown}; expected {sorted(known)}")
        filter = ApplicationFilter(
            statuses=statuses, assignee_id=actor.id if assignee == "me" else assignee
        )
        with self._uow_factory() as uow:
            items, next_cursor = uow.queries.list(filter, cursor, check_limit(limit))
        # A staff member's own application still appears with the borrower view of it.
        views = (ApplicationView.of(a, staff=a.borrower_id != actor.id) for a in items)
        return ApplicationPage(items=tuple(views), next_cursor=next_cursor)

    def activity(self, actor: Actor, application_id: str) -> list[ActivityItemView]:
        require_any_role(actor, STAFF_ROLES)
        with self._uow_factory() as uow:
            application = self._load(uow, application_id)
            events = uow.queries.events(application.id)
        return [activity_item(event) for event in events]

    def reason_codes(self, actor: Actor) -> list[ReasonCodeView]:
        require_any_role(actor, STAFF_ROLES)
        return [
            ReasonCodeView(
                code=c.code, label=c.label, borrower_text=c.borrower_text, outcome=c.outcome
            )
            for c in self._reason_codes.codes
        ]

    def metrics(self, actor: Actor) -> MetricsView:
        require_any_role(actor, STAFF_ROLES)
        now = self._clock.now()
        # One extra day so the oldest local calendar day in the window is complete.
        since = now - timedelta(days=METRICS_WINDOW_DAYS + 1)
        with self._uow_factory() as uow:
            deadlines = uow.queries.open_sla_deadlines()
            decisions = uow.queries.decisions_since(since)
            submissions = uow.queries.submissions_since(since)
        return compute_metrics(
            now=now,
            timezone=self._settings.timezone,
            open_sla_deadlines=deadlines,
            decisions=decisions,
            submissions=submissions,
        )

    # --- Internals -----------------------------------------------------------------------

    def _run_idempotent(
        self,
        scope: str,
        command: SubmitApplication | AssignApplication | DecideApplication | AcceptOffer,
        attempt: Callable[[UnitOfWork], LoanApplication],
        *,
        staff: bool,
    ) -> ApplicationView:
        """Run `attempt` once per idempotency key; replays return the original response.

        The aggregate change, its outbox events and the idempotency record commit together.
        """
        key, fingerprint = command.idempotency_key, command.fingerprint()
        try:
            with self._uow_factory() as uow:
                replay = self._replay(uow, scope, key, fingerprint)
                if replay is not None:
                    return replay
                application = attempt(uow)
                view = ApplicationView.of(application, staff=staff)
                uow.outbox.append(application.pull_events())
                uow.idempotency.put(
                    scope, key, IdempotencyRecord(fingerprint, str(application.id), view.to_json())
                )
                uow.commit()
                return view
        except IdempotencyConflict:
            raise
        except Conflict:
            # A concurrent request may have claimed the same key between our check and commit.
            with self._uow_factory() as uow:
                replay = self._replay(uow, scope, key, fingerprint)
            if replay is None:
                raise
            return replay

    @staticmethod
    def _replay(uow: UnitOfWork, scope: str, key: str, fingerprint: str) -> ApplicationView | None:
        record = uow.idempotency.get(scope, key)
        if record is None:
            return None
        if record.fingerprint != fingerprint:
            raise IdempotencyConflict("idempotency key was already used for a different request")
        return ApplicationView.from_json(record.response)

    def _submitted_identity(self, borrower_id: str) -> BorrowerIdentity:
        identity = self._identities.get(borrower_id)
        if identity is None or not identity.submitted:
            raise IdentityNotSubmitted("submit your identity for verification before applying")
        if identity.mobile_money_number is None:
            raise IdentityNotSubmitted("complete your profile before applying")
        if not identity.payout_number_proven:
            raise PhoneNotVerified(
                "Verify your mobile money number by SMS before you apply. "
                "We send loans only to a number you have proven is yours."
            )
        return identity

    def _check_one_at_a_time(self, uow: UnitOfWork, borrower_id: str, now: datetime) -> None:
        """One loan at a time (ADR 0018): no new application while another is undecided, an
        offer is still open, or a loan is being paid out or repaid."""
        mine = ApplicationFilter(
            borrower_id=borrower_id,
            statuses=(
                ApplicationStatus.SUBMITTED.value,
                ApplicationStatus.IN_REVIEW.value,
                ApplicationStatus.APPROVED.value,
            ),
        )
        items, _ = uow.queries.list(mine, None, 20)
        for application in items:
            offer = application.offer
            if application.status != ApplicationStatus.APPROVED or (
                offer is not None and not offer.is_expired(now)
            ):
                raise LoanInProgress(
                    "you already have an application in progress; finish it before applying again"
                )
        if self._open_loans is not None and self._open_loans.has_open_loan(borrower_id):
            raise LoanInProgress("repay your current loan before taking another one")

    def _check_assignee(self, assignee_id: str) -> None:
        """Only an active loan officer or credit manager can take an application."""
        member = self._staff.get(assignee_id)
        if member is None:
            raise AssigneeNotFound("no staff member has that id")
        if not member.roles & {Role.LOAN_OFFICER.value, Role.CREDIT_MANAGER.value}:
            raise AssigneeCannotReview(
                "this staff member cannot review applications; choose a loan officer "
                "or a credit manager"
            )
        if not member.active:
            raise AssigneeInactive("this staff member's account is switched off")

    def _check_limit(
        self, borrower_id: str, amount: Money, *, staff: bool = False
    ) -> BorrowerLimit:
        """Refuse a frozen borrower, or an amount above their limit (ADR 0007).

        Checked when the borrower applies and again when staff approve, since the limit or a
        freeze may have changed in between. `staff` words the message for the reviewer.
        The product's own range still applies on top (checked by the aggregate).
        """
        current = self._limits.get(borrower_id)
        if current is None:
            raise LimitsUnavailable("borrowing limits are not available yet; try again later")
        if current.frozen:
            raise BorrowingFrozen(
                "this borrower's borrowing is frozen until they repay a defaulted loan"
                if staff
                else "repay your overdue loan in full before applying again"
            )
        if amount.currency != current.limit.currency:
            raise LimitCurrencyMismatch(
                f"the borrowing limit is in {current.limit.currency}, not {amount.currency}; "
                "it cannot be checked"
            )
        if amount > current.limit:
            whose = "the borrower's" if staff else "your"
            raise AmountAboveLimit(
                f"the amount is above {whose} borrowing limit of {current.limit}",
                limit=f"{current.limit.amount:f}",
            )
        return current

    def _terms(self, product_id: str, version: int) -> ProductTerms:
        terms = self._catalog.get_terms(product_id, version)
        if terms is None:
            raise NotFound(f"loan terms {product_id} v{version} do not exist")
        return terms

    @staticmethod
    def _load(uow: UnitOfWork, application_id: str) -> LoanApplication:
        try:
            key = UUID(application_id)
        except ValueError:
            raise NotFound(f"application {application_id} not found") from None
        application = uow.applications.get(key)
        if application is None:
            raise NotFound(f"application {application_id} not found")
        return application


def accepted_offer_facts(application: LoanApplication) -> AcceptedOfferFacts | None:
    offer, acceptance = application.offer, application.acceptance
    if offer is None or acceptance is None:
        return None
    quote = offer.quote
    fees = sum((fee.amount.amount for fee in quote.fees), Decimal(0))
    return AcceptedOfferFacts(
        application_id=str(application.id),
        borrower_id=application.borrower_id,
        product_id=quote.product_id,
        currency=quote.currency,
        principal=str(quote.principal.amount),
        amount_received=str(quote.amount_received.amount),
        fees=str(fees),
        total_interest=str(quote.total_interest.amount),
        total_repayable=str(acceptance.total_repayable.amount),
        accepted_at=acceptance.accepted_at.isoformat(),
        instalments=tuple(
            InstalmentFacts(i.number, i.due_date.isoformat(), str(i.amount.amount))
            for i in quote.instalments
        ),
    )
