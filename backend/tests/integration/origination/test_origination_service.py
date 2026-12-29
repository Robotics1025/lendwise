from collections.abc import Callable
from datetime import timedelta
from uuid import UUID, uuid4

import pytest

from lending.origination.application.commands import (
    AcceptOffer,
    ApplicantInput,
    DecideApplication,
    DeclineOffer,
    SubmitApplication,
)
from lending.origination.application.errors import LoanInProgress
from lending.origination.application.service import OriginationService
from lending.origination.application.views import ApplicationView
from lending.origination.domain.events import (
    ApplicationRejected,
    ApplicationSubmitted,
    LoanApproved,
    OfferDeclined,
)
from lending.origination.domain.loan_application import InvalidApplication
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
    InMemoryUnitOfWork,
)
from lending.shared.application.errors import Conflict, IdempotencyConflict, NotFound
from lending.shared.application.security import Actor
from lending.shared.domain.model import StateConflict
from tests.support import FixedClock, make_origination_service


class RacingStore(InMemoryOriginationStore):
    """Runs a hook just before the next commit, to interleave a concurrent request."""

    def __init__(self) -> None:
        super().__init__()
        self.before_next_commit: Callable[[], object] | None = None

    def unit_of_work(self) -> InMemoryUnitOfWork:
        store = self

        class _RacingUnitOfWork(InMemoryUnitOfWork):
            def commit(self) -> None:
                hook, store.before_next_commit = store.before_next_commit, None
                if hook is not None:
                    hook()
                super().commit()

        return _RacingUnitOfWork(self)


def applicant_input(**overrides: str) -> ApplicantInput:
    fields = {
        "income_source": "salaried",
        "monthly_income": "1500000",
        "existing_loans": "0",
        "purpose": "School fees",
        "weekly_affordable_repayment": "60000",
    }
    fields.update(overrides)
    return ApplicantInput(**fields)


def submit_cmd(key: str = "k-1", **overrides: object) -> SubmitApplication:
    fields: dict[str, object] = {
        "idempotency_key": key,
        "borrower_id": "borrower-1",
        "product_id": "personal-loan",
        "product_version": 1,
        "amount": "1000000",
        "currency": "UGX",
        "term": 6,
        "term_unit": "month",
        "applicant": applicant_input(),
    }
    fields.update(overrides)
    return SubmitApplication(**fields)  # type: ignore[arg-type]


def decide_cmd(
    application_id: str,
    key: str = "d-1",
    outcome: str = "approve",
    codes: tuple[str, ...] | None = None,
    note: str = "Income verified",
) -> DecideApplication:
    if codes is None:
        codes = ("A01",) if outcome == "approve" else ("R01",)
    return DecideApplication(
        idempotency_key=key,
        application_id=application_id,
        outcome=outcome,
        reason_codes=codes,
        note=note,
    )


def decline_cmd(application_id: str, key: str = "dec-1") -> DeclineOffer:
    return DeclineOffer(idempotency_key=key, application_id=application_id)


def events_of(store: InMemoryOriginationStore, kind: type) -> list[object]:
    return [e for e in store.outbox if isinstance(e, kind)]


# --- Submission ---------------------------------------------------------------------------


def test_older_income_source_spelling_is_stored_as_the_shared_value(
    service: OriginationService, borrower: Actor
) -> None:
    view = service.submit(borrower, submit_cmd(applicant=applicant_input(income_source="salaried")))
    assert view.applicant is not None and view.applicant.income_source == "salary"


def test_a_declared_income_above_one_billion_is_refused_by_name(
    service: OriginationService, borrower: Actor
) -> None:
    with pytest.raises(InvalidApplication, match=r"applicant\.monthly_income"):
        service.submit(borrower, submit_cmd(applicant=applicant_input(monthly_income="1000000001")))


def test_submit_persists_application_and_outbox_event_together(
    service: OriginationService, store: InMemoryOriginationStore, borrower: Actor
) -> None:
    view = service.submit(borrower, submit_cmd())

    assert view.status == "submitted"
    assert view.amount == "1000000"
    assert UUID(view.id) in store.applications
    [event] = events_of(store, ApplicationSubmitted)
    assert isinstance(event, ApplicationSubmitted) and str(event.application_id) == view.id


def test_submit_replay_with_same_key_returns_same_application_without_new_event(
    service: OriginationService, store: InMemoryOriginationStore, borrower: Actor
) -> None:
    first = service.submit(borrower, submit_cmd())
    second = service.submit(borrower, submit_cmd())

    assert first == second
    assert len(store.applications) == 1
    assert len(events_of(store, ApplicationSubmitted)) == 1


def test_submit_replay_returns_original_response_after_later_decision(
    service: OriginationService, borrower: Actor, officer: Actor
) -> None:
    original = service.submit(borrower, submit_cmd())
    service.decide(officer, decide_cmd(original.id))

    replay = service.submit(borrower, submit_cmd())

    assert replay == original
    assert replay.status == "submitted" and replay.decision is None


def test_simultaneous_identical_submissions_replay_instead_of_conflicting(
    store: InMemoryOriginationStore, clock: FixedClock, borrower: Actor, personal_loan_v1: object
) -> None:
    racing_store = RacingStore()
    service = make_origination_service(
        uow_factory=racing_store.unit_of_work,
        catalog=InMemoryProductCatalog([personal_loan_v1]),  # type: ignore[list-item]
        clock=clock,
    )
    inner: list[ApplicationView] = []
    # The identical request commits while the outer one is between its checks and its commit.
    racing_store.before_next_commit = lambda: inner.append(service.submit(borrower, submit_cmd()))

    outer = service.submit(borrower, submit_cmd())

    assert outer == inner[0]
    assert len(racing_store.applications) == 1
    assert len(events_of(racing_store, ApplicationSubmitted)) == 1


def test_simultaneous_key_reuse_with_different_payload_still_conflicts(
    clock: FixedClock, borrower: Actor, personal_loan_v1: object
) -> None:
    racing_store = RacingStore()
    service = make_origination_service(
        uow_factory=racing_store.unit_of_work,
        catalog=InMemoryProductCatalog([personal_loan_v1]),  # type: ignore[list-item]
        clock=clock,
    )
    racing_store.before_next_commit = lambda: service.submit(borrower, submit_cmd(amount="200000"))

    with pytest.raises(IdempotencyConflict):
        service.submit(borrower, submit_cmd())


def test_submit_reusing_key_with_different_payload_conflicts(
    service: OriginationService, store: InMemoryOriginationStore, borrower: Actor
) -> None:
    service.submit(borrower, submit_cmd())
    with pytest.raises(IdempotencyConflict):
        service.submit(borrower, submit_cmd(amount="2000000"))
    assert len(store.applications) == 1


def test_submit_unknown_product_version(service: OriginationService, borrower: Actor) -> None:
    with pytest.raises(NotFound):
        service.submit(borrower, submit_cmd(product_version=2))


def test_failed_submission_stores_nothing(
    service: OriginationService, store: InMemoryOriginationStore, borrower: Actor
) -> None:
    with pytest.raises(InvalidApplication):
        service.submit(borrower, submit_cmd(amount="1"))
    assert store.applications == {}
    assert store.outbox == []
    assert store.idempotency == {}


# --- Decisions ----------------------------------------------------------------------------


def test_approve_records_decision_and_event(
    service: OriginationService,
    store: InMemoryOriginationStore,
    clock: FixedClock,
    borrower: Actor,
    officer: Actor,
) -> None:
    app = service.submit(borrower, submit_cmd())
    clock.current += timedelta(hours=1)

    view = service.decide(officer, decide_cmd(app.id))

    assert view.status == "approved"
    assert view.decision is not None
    assert view.decision.actor_id == "officer-1"
    assert view.decision.reason_codes == ("A01",)
    assert view.decision.note == "Income verified"
    assert view.decision.decided_at == clock.current.isoformat()
    assert len(events_of(store, LoanApproved)) == 1


def test_application_cannot_be_approved_twice(
    service: OriginationService,
    store: InMemoryOriginationStore,
    borrower: Actor,
    officer: Actor,
) -> None:
    app = service.submit(borrower, submit_cmd())
    service.decide(officer, decide_cmd(app.id, key="d-1"))

    with pytest.raises(StateConflict):
        service.decide(officer, decide_cmd(app.id, key="d-2"))
    assert len(events_of(store, LoanApproved)) == 1


def test_decision_replay_with_same_key_is_idempotent(
    service: OriginationService,
    store: InMemoryOriginationStore,
    borrower: Actor,
    officer: Actor,
) -> None:
    app = service.submit(borrower, submit_cmd())
    first = service.decide(officer, decide_cmd(app.id))
    second = service.decide(officer, decide_cmd(app.id))

    assert first == second
    assert len(events_of(store, LoanApproved)) == 1


def test_decision_key_reuse_with_different_outcome_conflicts(
    service: OriginationService, borrower: Actor, officer: Actor
) -> None:
    app = service.submit(borrower, submit_cmd())
    service.decide(officer, decide_cmd(app.id))
    with pytest.raises(IdempotencyConflict):
        service.decide(officer, decide_cmd(app.id, outcome="reject"))


def test_decide_unknown_application(service: OriginationService, officer: Actor) -> None:
    with pytest.raises(NotFound):
        service.decide(officer, decide_cmd(str(uuid4())))


def test_decide_rejects_unknown_outcome(
    service: OriginationService, borrower: Actor, officer: Actor
) -> None:
    app = service.submit(borrower, submit_cmd())
    with pytest.raises(InvalidApplication):
        service.decide(officer, decide_cmd(app.id, outcome="maybe"))


# --- Concurrency and atomicity -------------------------------------------------------------


def test_concurrent_approvals_cannot_both_commit(
    service: OriginationService,
    store: InMemoryOriginationStore,
    clock: FixedClock,
    borrower: Actor,
) -> None:
    app_id = UUID(service.submit(borrower, submit_cmd()).id)
    decided_at = clock.now() + timedelta(minutes=5)

    with store.unit_of_work() as first, store.unit_of_work() as second:
        a = first.applications.get(app_id)
        b = second.applications.get(app_id)
        assert a is not None and b is not None
        a.reject(actor_id="officer-1", reason_codes=("R01",), note="", decided_at=decided_at)
        b.reject(actor_id="officer-2", reason_codes=("R01",), note="", decided_at=decided_at)
        for uow, application in ((first, a), (second, b)):
            uow.applications.update(application)
            uow.outbox.append(application.pull_events())

        first.commit()
        with pytest.raises(Conflict):
            second.commit()

    assert len(events_of(store, ApplicationRejected)) == 1
    stored = store.applications[app_id]
    assert stored.decision is not None and stored.decision.actor_id == "officer-1"


def test_uncommitted_unit_of_work_leaves_no_trace(
    store: InMemoryOriginationStore,
    service: OriginationService,
    borrower: Actor,
    clock: FixedClock,
) -> None:
    app_id = UUID(service.submit(borrower, submit_cmd()).id)
    outbox_before = list(store.outbox)

    with store.unit_of_work() as uow:
        app = uow.applications.get(app_id)
        assert app is not None
        app.reject(actor_id="officer-1", reason_codes=("R01",), note="", decided_at=clock.now())
        uow.applications.update(app)
        uow.outbox.append(app.pull_events())
        # no commit

    assert store.applications[app_id].status == "submitted"
    assert store.outbox == outbox_before


# --- One loan at a time (ADR 0018) ---------------------------------------------------------


class _OpenLoans:
    def __init__(self, *borrowers: str) -> None:
        self.borrowers = set(borrowers)

    def has_open_loan(self, borrower_id: str) -> bool:
        return borrower_id in self.borrowers


def test_second_application_is_refused_while_one_is_in_progress(
    service: OriginationService, borrower: Actor
) -> None:
    service.submit(borrower, submit_cmd("k-1"))

    with pytest.raises(LoanInProgress):
        service.submit(borrower, submit_cmd("k-2"))


def test_new_application_is_refused_while_a_loan_is_open(
    store: InMemoryOriginationStore,
    clock: FixedClock,
    borrower: Actor,
    catalog: InMemoryProductCatalog,
) -> None:
    service = make_origination_service(
        uow_factory=store.unit_of_work,
        catalog=catalog,
        clock=clock,
        open_loans=_OpenLoans("borrower-1"),
    )

    with pytest.raises(LoanInProgress):
        service.submit(borrower, submit_cmd())


def test_applying_again_is_allowed_after_a_rejection(
    service: OriginationService, borrower: Actor, officer: Actor
) -> None:
    first = service.submit(borrower, submit_cmd("k-1"))
    service.decide(officer, decide_cmd(first.id, outcome="reject"))

    second = service.submit(borrower, submit_cmd("k-2"))

    assert second.status == "submitted"


# --- Offer decline ------------------------------------------------------------------------


def test_decline_offer_updates_status_emits_event_and_replays(
    service: OriginationService,
    store: InMemoryOriginationStore,
    clock: FixedClock,
    borrower: Actor,
    officer: Actor,
) -> None:
    app = service.submit(borrower, submit_cmd("k-1"))
    service.decide(officer, decide_cmd(app.id))
    clock.current += timedelta(hours=1)

    first = service.decline_offer(borrower, decline_cmd(app.id, key="decline-1"))
    declined_at = clock.current
    clock.current += timedelta(hours=2)
    second = service.decline_offer(borrower, decline_cmd(app.id, key="decline-1"))

    assert first == second
    assert first.status == "offer_declined"
    assert first.offer is not None and first.offer.accepted_at is None
    assert "actor_id" not in first.to_dict()["decision"]
    assert "note" not in first.to_dict()["decision"]
    [event] = events_of(store, OfferDeclined)
    assert isinstance(event, OfferDeclined)
    assert (str(event.application_id), event.borrower_id, event.occurred_at) == (
        app.id,
        borrower.id,
        declined_at,
    )
    assert service.accepted_offers(borrower.id) == []
    assert service.offers_expiring(declined_at, declined_at + timedelta(days=30)) == []


def test_decline_key_reuse_for_other_application_conflicts(
    service: OriginationService, borrower: Actor, officer: Actor
) -> None:
    first = service.submit(borrower, submit_cmd("k-1"))
    service.decide(officer, decide_cmd(first.id, key="d-1"))
    service.decline_offer(borrower, decline_cmd(first.id, key="decline-1"))

    with pytest.raises(IdempotencyConflict):
        service.decline_offer(borrower, decline_cmd(str(uuid4()), key="decline-1"))


def test_declining_offer_immediately_unblocks_new_application(
    service: OriginationService, borrower: Actor, officer: Actor
) -> None:
    first = service.submit(borrower, submit_cmd("k-1"))
    service.decide(officer, decide_cmd(first.id))
    with pytest.raises(LoanInProgress):
        service.submit(borrower, submit_cmd("k-2"))

    declined = service.decline_offer(borrower, decline_cmd(first.id))
    assert declined.status == "offer_declined"

    second = service.submit(borrower, submit_cmd("k-2"))
    assert second.status == "submitted"


def test_decline_offer_rejects_expired_accepted_declined_submitted_and_rejected(
    service: OriginationService,
    clock: FixedClock,
    borrower: Actor,
    officer: Actor,
) -> None:
    submitted = service.submit(borrower, submit_cmd("k-sub"))
    with pytest.raises(StateConflict):
        service.decline_offer(borrower, decline_cmd(submitted.id, key="dec-sub"))

    service.decide(officer, decide_cmd(submitted.id, key="d-rej", outcome="reject"))
    with pytest.raises(StateConflict):
        service.decline_offer(borrower, decline_cmd(submitted.id, key="dec-rej"))

    accepted_app = service.submit(borrower, submit_cmd("k-acc"))
    approved_view = service.decide(officer, decide_cmd(accepted_app.id, key="d-acc"))
    assert approved_view.offer is not None
    service.accept_offer(
        borrower,
        AcceptOffer(
            idempotency_key="accept-1",
            application_id=accepted_app.id,
            quote_total_repayable=approved_view.offer.quote.total_repayable,
            confirmation_text=approved_view.offer.confirmation_text_required,
        ),
    )
    with pytest.raises(StateConflict):
        service.decline_offer(borrower, decline_cmd(accepted_app.id, key="dec-acc"))

    # A second borrower exercises expired and already-declined without open-loan interference.
    other = Actor("borrower-2", borrower.roles)
    expired_app = service.submit(other, submit_cmd("k-exp", borrower_id=other.id))
    service.decide(officer, decide_cmd(expired_app.id, key="d-exp"))
    clock.current += timedelta(days=7)
    with pytest.raises(StateConflict, match="expired"):
        service.decline_offer(other, decline_cmd(expired_app.id, key="dec-exp"))

    declined_app = service.submit(other, submit_cmd("k-dec", borrower_id=other.id))
    service.decide(officer, decide_cmd(declined_app.id, key="d-dec"))
    service.decline_offer(other, decline_cmd(declined_app.id, key="dec-1"))
    with pytest.raises(StateConflict):
        service.decline_offer(other, decline_cmd(declined_app.id, key="dec-2"))
