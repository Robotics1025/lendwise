from datetime import timedelta
from uuid import UUID, uuid4

import pytest

from lending.origination.application.commands import DecideApplication, SubmitApplication
from lending.origination.application.service import OriginationService
from lending.origination.domain.events import ApplicationSubmitted, LoanApproved
from lending.origination.domain.loan_application import InvalidApplication
from lending.origination.infrastructure.in_memory import InMemoryOriginationStore
from lending.shared.application.errors import Conflict, IdempotencyConflict, NotFound
from lending.shared.application.security import Actor
from lending.shared.domain.model import StateConflict
from tests.support import FixedClock


def submit_cmd(key: str = "k-1", **overrides: object) -> SubmitApplication:
    fields: dict[str, object] = {
        "idempotency_key": key,
        "borrower_id": "borrower-1",
        "product_id": "personal-loan",
        "product_version": 1,
        "amount": "1000000",
        "currency": "UGX",
        "term_months": 6,
    }
    fields.update(overrides)
    return SubmitApplication(**fields)  # type: ignore[arg-type]


def decide_cmd(
    application_id: str, key: str = "d-1", outcome: str = "approve"
) -> DecideApplication:
    return DecideApplication(
        idempotency_key=key,
        application_id=application_id,
        outcome=outcome,
        reason="Income verified",
    )


def events_of(store: InMemoryOriginationStore, kind: type) -> list[object]:
    return [e for e in store.outbox if isinstance(e, kind)]


# --- Submission ---------------------------------------------------------------------------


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
    assert view.decision.reason == "Income verified"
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
        a.approve(actor_id="officer-1", reason="ok", decided_at=decided_at)
        b.approve(actor_id="officer-2", reason="ok", decided_at=decided_at)
        for uow, application in ((first, a), (second, b)):
            uow.applications.update(application)
            uow.outbox.append(application.pull_events())

        first.commit()
        with pytest.raises(Conflict):
            second.commit()

    assert len(events_of(store, LoanApproved)) == 1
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
        app.approve(actor_id="officer-1", reason="ok", decided_at=clock.now())
        uow.applications.update(app)
        uow.outbox.append(app.pull_events())
        # no commit

    assert store.applications[app_id].status == "submitted"
    assert store.outbox == outbox_before
