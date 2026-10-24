"""Use cases for submitting, deciding and reading loan applications."""

from __future__ import annotations

from collections.abc import Callable
from uuid import UUID, uuid4

from lending.origination.application.commands import (
    DecideApplication,
    QuoteLoan,
    SubmitApplication,
)
from lending.origination.application.ports import ProductCatalog, UnitOfWork
from lending.origination.application.settings import OriginationSettings
from lending.origination.application.views import ApplicationView, QuoteView
from lending.origination.domain.loan_application import (
    DecisionOutcome,
    InvalidApplication,
    LoanApplication,
    ProductTerms,
)
from lending.origination.domain.quote import compute_quote
from lending.shared.application.errors import (
    Conflict,
    IdempotencyConflict,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.ports import Clock, IdempotencyRecord
from lending.shared.application.security import Actor, Role, require_role
from lending.shared.domain.money import Money


class OriginationService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        catalog: ProductCatalog,
        clock: Clock,
        settings: OriginationSettings,
        new_id: Callable[[], UUID] = uuid4,
    ) -> None:
        self._uow_factory = uow_factory
        self._catalog = catalog
        self._clock = clock
        self._settings = settings
        self._new_id = new_id

    def quote(self, command: QuoteLoan) -> QuoteView:
        """Public, non-binding price; the same calculation later prices the binding offer."""
        terms = self._terms(command.product_id, command.product_version)
        now = self._clock.now()
        quote = compute_quote(
            terms,
            Money.of(command.amount, terms.currency),
            command.term_months,
            now.astimezone(self._settings.timezone).date(),
            quoted_at=now,
        )
        return QuoteView.of(quote)

    def submit(self, actor: Actor, command: SubmitApplication) -> ApplicationView:
        require_role(actor, Role.BORROWER)
        if command.borrower_id != actor.id:
            raise PermissionDenied("borrowers may only apply for themselves")

        scope = f"origination.submit:{actor.id}"
        fingerprint = command.fingerprint()

        def attempt(uow: UnitOfWork) -> ApplicationView:
            terms = self._terms(command.product_id, command.product_version)
            application = LoanApplication.submit(
                id=self._new_id(),
                borrower_id=command.borrower_id,
                terms=terms,
                amount=Money.of(command.amount, command.currency),
                term_months=command.term_months,
                submitted_at=self._clock.now(),
            )
            uow.applications.add(application)
            return self._stage(uow, application, scope, command.idempotency_key, fingerprint)

        return self._run_idempotent(scope, command.idempotency_key, fingerprint, attempt)

    def decide(self, actor: Actor, command: DecideApplication) -> ApplicationView:
        require_role(actor, Role.LOAN_OFFICER)

        scope = f"origination.decide:{actor.id}"
        fingerprint = command.fingerprint()

        def attempt(uow: UnitOfWork) -> ApplicationView:
            try:
                outcome = DecisionOutcome(command.outcome)
            except ValueError:
                raise InvalidApplication(f"unknown outcome {command.outcome!r}") from None
            application = self._load(uow, command.application_id)
            decide = (
                application.approve if outcome is DecisionOutcome.APPROVE else application.reject
            )
            decide(actor_id=actor.id, reason=command.reason, decided_at=self._clock.now())
            uow.applications.update(application)
            return self._stage(uow, application, scope, command.idempotency_key, fingerprint)

        return self._run_idempotent(scope, command.idempotency_key, fingerprint, attempt)

    def get(self, actor: Actor, application_id: str) -> ApplicationView:
        if not (actor.has(Role.LOAN_OFFICER) or actor.has(Role.BORROWER)):
            raise PermissionDenied("not allowed to view loan applications")
        with self._uow_factory() as uow:
            application = self._load(uow, application_id)
        if not actor.has(Role.LOAN_OFFICER) and application.borrower_id != actor.id:
            # Same response as a missing id, so other borrowers' ids cannot be probed.
            raise NotFound(f"application {application_id} not found")
        return ApplicationView.of(application)

    def _run_idempotent(
        self,
        scope: str,
        key: str,
        fingerprint: str,
        attempt: Callable[[UnitOfWork], ApplicationView],
    ) -> ApplicationView:
        """Run `attempt` once per idempotency key; replays return the original response."""
        try:
            with self._uow_factory() as uow:
                replay = self._replay(uow, scope, key, fingerprint)
                if replay is not None:
                    return replay
                view = attempt(uow)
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
    def _stage(
        uow: UnitOfWork,
        application: LoanApplication,
        scope: str,
        key: str,
        fingerprint: str,
    ) -> ApplicationView:
        view = ApplicationView.of(application)
        uow.outbox.append(application.pull_events())
        uow.idempotency.put(
            scope, key, IdempotencyRecord(fingerprint, str(application.id), view.to_json())
        )
        return view

    @staticmethod
    def _replay(uow: UnitOfWork, scope: str, key: str, fingerprint: str) -> ApplicationView | None:
        record = uow.idempotency.get(scope, key)
        if record is None:
            return None
        if record.fingerprint != fingerprint:
            raise IdempotencyConflict("idempotency key was already used for a different request")
        return ApplicationView.from_json(record.response)

    def _terms(self, product_id: str, version: int) -> ProductTerms:
        terms = self._catalog.get_terms(product_id, version)
        if terms is None:
            raise NotFound(f"product {product_id} v{version} does not exist")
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
