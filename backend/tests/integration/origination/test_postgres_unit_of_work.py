"""The PostgreSQL unit of work keeps the in-memory adapter's guarantees (ADR 0003).

Runs against a throwaway PostgreSQL 16 container migrated with Alembic. Skipped when Docker
is unavailable.
"""

from __future__ import annotations

import threading
from datetime import timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

import pytest

pytest.importorskip("testcontainers.postgres")

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Engine, func, select, text
from sqlalchemy.exc import IntegrityError

from lending.origination.application.ports import BorrowerLimit
from lending.origination.application.service import OriginationService
from lending.origination.domain.loan_application import (
    InvalidApplication,
    LoanApplication,
    ProductTerms,
)

# Registers origination.credit_checks on the origination metadata (ADR 0030).
from lending.origination.infrastructure import credit_check_store  # noqa: F401
from lending.origination.infrastructure.in_memory import (
    FixedBorrowingLimits,
    InMemoryProductCatalog,
)
from lending.origination.infrastructure.postgres import (
    PostgresOriginationStore,
    idempotency_keys,
    loan_applications,
    metadata,
    outbox,
)
from lending.shared.application.errors import Conflict, IdempotencyConflict
from lending.shared.application.ports import IdempotencyRecord
from lending.shared.application.security import Actor, Role
from lending.shared.domain.model import StateConflict
from lending.shared.domain.money import Money
from tests.integration.conftest import alembic_config
from tests.support import SUBMITTED_AT, FixedClock, make_origination_service
from tests.unit.origination.test_lifecycle import profile

from .test_origination_service import decide_cmd, submit_cmd

PROFILE = profile()

pytestmark = pytest.mark.postgres


@pytest.fixture
def pg_service(
    pg_store: PostgresOriginationStore, clock: FixedClock, personal_loan_v1: ProductTerms
) -> OriginationService:
    return make_origination_service(
        uow_factory=pg_store.unit_of_work,
        catalog=InMemoryProductCatalog([personal_loan_v1]),
        clock=clock,
    )


def count(engine: Engine, table: Any, *where: Any) -> int:
    with engine.connect() as conn:
        return int(conn.execute(select(func.count()).select_from(table).where(*where)).scalar_one())


def outbox_rows(engine: Engine, event_type: str | None = None) -> list[Any]:
    query = select(outbox).order_by(outbox.c.id)
    if event_type is not None:
        query = query.where(outbox.c.event_type == event_type)
    with engine.connect() as conn:
        return list(conn.execute(query))


def record(resource_id: str) -> IdempotencyRecord:
    return IdempotencyRecord(fingerprint="f", resource_id=resource_id, response="{}")


def load(pg_store: PostgresOriginationStore, app_id: UUID) -> LoanApplication:
    with pg_store.unit_of_work() as uow:
        application = uow.applications.get(app_id)
    assert application is not None
    return application


# --- Schema --------------------------------------------------------------------------------


def test_migrations_match_adapter_table_definitions(engine: Engine) -> None:
    with engine.connect() as conn:
        context = MigrationContext.configure(
            conn,
            opts={
                "include_schemas": True,
                "include_name": lambda name, type_, _: type_ != "schema" or name == "origination",
            },
        )
        assert compare_metadata(context, metadata) == []


# --- Submission ----------------------------------------------------------------------------


def test_submit_persists_application_outbox_and_idempotency_together(
    pg_service: OriginationService,
    pg_store: PostgresOriginationStore,
    engine: Engine,
    borrower: Actor,
) -> None:
    view = pg_service.submit(borrower, submit_cmd())

    stored = load(pg_store, UUID(view.id))
    assert stored.status == "submitted"
    assert stored.version == 1
    assert stored.submitted_at == SUBMITTED_AT

    [row] = outbox_rows(engine)
    assert row.event_type == "ApplicationSubmitted"
    assert row.aggregate_id == UUID(view.id)
    assert row.published_at is None
    assert row.occurred_at == SUBMITTED_AT
    assert row.payload == {
        "occurred_at": SUBMITTED_AT.isoformat(),
        "application_id": view.id,
        "borrower_id": "borrower-1",
        "product_id": "personal-loan",
        "product_version": 1,
        "amount": {"amount": "1000000", "currency": "UGX"},
        "term": 6,
        "term_unit": "month",
    }
    assert count(engine, idempotency_keys) == 1


def test_submit_replay_with_same_key_adds_no_outbox_row(
    pg_service: OriginationService, engine: Engine, borrower: Actor
) -> None:
    first = pg_service.submit(borrower, submit_cmd())
    second = pg_service.submit(borrower, submit_cmd())

    assert first == second
    assert count(engine, loan_applications) == 1
    assert len(outbox_rows(engine)) == 1


def test_submit_reusing_key_with_different_payload_conflicts(
    pg_service: OriginationService, engine: Engine, borrower: Actor
) -> None:
    pg_service.submit(borrower, submit_cmd())
    with pytest.raises(IdempotencyConflict):
        pg_service.submit(borrower, submit_cmd(amount="2000000"))
    assert count(engine, loan_applications) == 1
    assert len(outbox_rows(engine)) == 1


def test_failed_domain_validation_stores_nothing(
    pg_service: OriginationService, engine: Engine, borrower: Actor
) -> None:
    with pytest.raises(InvalidApplication):
        pg_service.submit(borrower, submit_cmd(amount="1"))
    assert count(engine, loan_applications) == 0
    assert count(engine, outbox) == 0
    assert count(engine, idempotency_keys) == 0


@pytest.mark.parametrize("amount", ["5000000", "100000", "1234567"])
def test_amount_round_trips_exactly_as_decimal(
    pg_service: OriginationService,
    pg_store: PostgresOriginationStore,
    engine: Engine,
    borrower: Actor,
    amount: str,
) -> None:
    view = pg_service.submit(borrower, submit_cmd(amount=amount))

    stored = load(pg_store, UUID(view.id))
    assert stored.amount == Money.of(amount, "UGX")
    assert isinstance(stored.amount.amount, Decimal)
    assert f"{stored.amount.amount:f}" == amount
    assert pg_service.get(borrower, view.id).amount == amount
    with engine.connect() as conn:
        raw = conn.execute(select(loan_applications.c.amount)).scalar_one()
    assert isinstance(raw, Decimal) and raw == Decimal(amount)
    assert outbox_rows(engine)[0].payload["amount"] == {"amount": amount, "currency": "UGX"}


def test_two_decimal_currency_round_trips_exactly(
    pg_store: PostgresOriginationStore, clock: FixedClock
) -> None:
    usd = ProductTerms(
        product_id="usd-loan",
        version=1,
        min_amount=Money.of("10.00", "USD"),
        max_amount=Money.of("99999999.99", "USD"),
        term_unit="month",
        allowed_terms=tuple(range(1, 13)),
        open_for_applications=True,
        monthly_interest_rate=Decimal("2.5"),
        interest_basis="reducing",
    )
    service = make_origination_service(
        uow_factory=pg_store.unit_of_work,
        catalog=InMemoryProductCatalog([usd]),
        clock=clock,
        limits=FixedBorrowingLimits(
            BorrowerLimit(limit=Money.of("99999999.99", "USD"), frozen=False)
        ),
    )
    view = service.submit(
        Actor("borrower-1", frozenset({Role.BORROWER})),
        submit_cmd(product_id="usd-loan", amount="12345678.91", currency="USD"),
    )
    assert load(pg_store, UUID(view.id)).amount == Money(Decimal("12345678.91"), "USD")


# --- Decisions -----------------------------------------------------------------------------


def test_approve_persists_decision_and_one_event(
    pg_service: OriginationService,
    pg_store: PostgresOriginationStore,
    engine: Engine,
    clock: FixedClock,
    borrower: Actor,
    officer: Actor,
) -> None:
    app = pg_service.submit(borrower, submit_cmd())
    clock.current += timedelta(hours=1)

    view = pg_service.decide(officer, decide_cmd(app.id))

    assert view.status == "approved"
    stored = load(pg_store, UUID(app.id))
    assert stored.version == 2
    assert stored.decision is not None
    assert stored.decision.actor_id == "officer-1"
    assert stored.decision.decided_at == clock.current
    assert pg_service.get(officer, app.id) == view
    [approved] = outbox_rows(engine, "LoanApproved")
    assert approved.payload["actor_id"] == "officer-1"
    assert approved.payload["reason_codes"] == ["A01"]
    assert approved.payload["offer_total_repayable"] == {"amount": "1089300", "currency": "UGX"}
    assert "note" not in approved.payload


def test_application_cannot_be_approved_twice(
    pg_service: OriginationService, engine: Engine, borrower: Actor, officer: Actor
) -> None:
    app = pg_service.submit(borrower, submit_cmd())
    pg_service.decide(officer, decide_cmd(app.id, key="d-1"))

    with pytest.raises(StateConflict):
        pg_service.decide(officer, decide_cmd(app.id, key="d-2"))
    assert len(outbox_rows(engine, "LoanApproved")) == 1
    assert count(engine, idempotency_keys, idempotency_keys.c.key == "d-2") == 0


def test_decision_replay_with_same_key_is_idempotent(
    pg_service: OriginationService, engine: Engine, borrower: Actor, officer: Actor
) -> None:
    app = pg_service.submit(borrower, submit_cmd())
    first = pg_service.decide(officer, decide_cmd(app.id))
    second = pg_service.decide(officer, decide_cmd(app.id))

    assert first == second
    assert len(outbox_rows(engine, "LoanApproved")) == 1


def test_reject_persists_rejection(
    pg_service: OriginationService,
    pg_store: PostgresOriginationStore,
    engine: Engine,
    borrower: Actor,
    officer: Actor,
) -> None:
    app = pg_service.submit(borrower, submit_cmd())
    view = pg_service.decide(officer, decide_cmd(app.id, outcome="reject"))

    assert view.status == "rejected"
    assert load(pg_store, UUID(app.id)).status == "rejected"
    assert len(outbox_rows(engine, "ApplicationRejected")) == 1


# --- Concurrency and atomicity -------------------------------------------------------------


def test_concurrent_approvals_cannot_both_commit(
    pg_service: OriginationService,
    pg_store: PostgresOriginationStore,
    engine: Engine,
    clock: FixedClock,
    borrower: Actor,
) -> None:
    app_id = UUID(pg_service.submit(borrower, submit_cmd()).id)
    decided_at = clock.now() + timedelta(minutes=5)

    with pg_store.unit_of_work() as first, pg_store.unit_of_work() as second:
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

    assert len(outbox_rows(engine, "ApplicationRejected")) == 1
    stored = load(pg_store, app_id)
    assert stored.decision is not None and stored.decision.actor_id == "officer-1"
    assert stored.version == 2


def test_concurrent_decisions_from_threads_have_exactly_one_winner(
    pg_service: OriginationService,
    engine: Engine,
    borrower: Actor,
) -> None:
    app_id = pg_service.submit(borrower, submit_cmd()).id
    officers = [Actor(f"officer-{i}", frozenset({Role.LOAN_OFFICER})) for i in range(8)]
    barrier = threading.Barrier(len(officers))
    outcomes: list[str] = []
    lock = threading.Lock()

    def decide(actor: Actor) -> None:
        barrier.wait()
        try:
            pg_service.decide(actor, decide_cmd(app_id, key=f"key-{actor.id}"))
            result = "ok"
        except (Conflict, StateConflict):
            result = "lost"
        with lock:
            outcomes.append(result)

    threads = [threading.Thread(target=decide, args=(o,)) for o in officers]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)

    assert sorted(outcomes) == ["lost"] * (len(officers) - 1) + ["ok"]
    assert len(outbox_rows(engine, "LoanApproved")) == 1
    assert (
        count(engine, idempotency_keys, idempotency_keys.c.scope.like("origination.decide%")) == 1
    )


def test_uncommitted_unit_of_work_leaves_no_trace(
    pg_service: OriginationService,
    pg_store: PostgresOriginationStore,
    engine: Engine,
    clock: FixedClock,
    borrower: Actor,
) -> None:
    app_id = UUID(pg_service.submit(borrower, submit_cmd()).id)
    outbox_before = outbox_rows(engine)

    with pg_store.unit_of_work() as uow:
        app = uow.applications.get(app_id)
        assert app is not None
        app.reject(actor_id="officer-1", reason_codes=("R01",), note="", decided_at=clock.now())
        uow.applications.update(app)
        uow.outbox.append(app.pull_events())
        uow.idempotency.put("scope", "never-committed", record(str(app_id)))
        # no commit

    assert load(pg_store, app_id).status == "submitted"
    assert outbox_rows(engine) == outbox_before
    assert count(engine, idempotency_keys, idempotency_keys.c.key == "never-committed") == 0


def test_exception_inside_unit_of_work_rolls_back(
    pg_store: PostgresOriginationStore, engine: Engine, personal_loan_v1: ProductTerms
) -> None:
    application = LoanApplication.submit(
        id=uuid4(),
        borrower_id="borrower-1",
        terms=personal_loan_v1,
        amount=Money.of("200000", "UGX"),
        term=3,
        term_unit="month",
        submitted_at=SUBMITTED_AT,
        applicant=PROFILE,
        sla_due_at=SUBMITTED_AT,
    )
    with pytest.raises(RuntimeError, match="boom"), pg_store.unit_of_work() as uow:
        uow.applications.add(application)
        uow.outbox.append(application.pull_events())
        raise RuntimeError("boom")
    assert count(engine, loan_applications) == 0
    assert count(engine, outbox) == 0


def test_duplicate_application_id_conflicts_and_writes_nothing_else(
    pg_store: PostgresOriginationStore, engine: Engine, personal_loan_v1: ProductTerms
) -> None:
    app_id = uuid4()

    def new_application() -> LoanApplication:
        return LoanApplication.submit(
            id=app_id,
            borrower_id="borrower-1",
            terms=personal_loan_v1,
            amount=Money.of("200000", "UGX"),
            term=3,
            term_unit="month",
            submitted_at=SUBMITTED_AT,
            applicant=PROFILE,
            sla_due_at=SUBMITTED_AT,
        )

    for attempt in range(2):
        with pg_store.unit_of_work() as uow:
            application = new_application()
            uow.applications.add(application)
            uow.outbox.append(application.pull_events())
            uow.idempotency.put("scope", f"k-{attempt}", record(str(app_id)))
            if attempt == 0:
                uow.commit()
            else:
                with pytest.raises(Conflict):
                    uow.commit()

    assert count(engine, loan_applications) == 1
    assert count(engine, outbox) == 1
    assert count(engine, idempotency_keys, idempotency_keys.c.key == "k-1") == 0


def test_concurrent_claim_of_same_idempotency_key_conflicts(
    pg_store: PostgresOriginationStore, engine: Engine, personal_loan_v1: ProductTerms
) -> None:
    def new_application() -> LoanApplication:
        return LoanApplication.submit(
            id=uuid4(),
            borrower_id="borrower-1",
            terms=personal_loan_v1,
            amount=Money.of("200000", "UGX"),
            term=3,
            term_unit="month",
            submitted_at=SUBMITTED_AT,
            applicant=PROFILE,
            sla_due_at=SUBMITTED_AT,
        )

    with pg_store.unit_of_work() as first, pg_store.unit_of_work() as second:
        for uow in (first, second):
            assert uow.idempotency.get("origination.submit:borrower-1", "same") is None
            application = new_application()
            uow.applications.add(application)
            uow.outbox.append(application.pull_events())
            uow.idempotency.put(
                "origination.submit:borrower-1", "same", record(str(application.id))
            )
        first.commit()
        with pytest.raises(Conflict, match="idempotency"):
            second.commit()

    assert count(engine, loan_applications) == 1
    assert count(engine, outbox) == 1
    assert count(engine, idempotency_keys) == 1


# --- Database constraints back up the domain -----------------------------------------------


def _raw_application(**overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "id": uuid4(),
        "borrower_id": "b",
        "product_id": "p",
        "product_version": 1,
        "amount": Decimal("100"),
        "currency": "UGX",
        "term": 1,
        "term_unit": "month",
        "submitted_at": SUBMITTED_AT,
        "sla_due_at": SUBMITTED_AT,
        "status": "submitted",
        "version": 1,
    }
    row.update(overrides)
    return row


@pytest.mark.parametrize(
    "overrides",
    [
        {"amount": Decimal("0")},
        {"amount": Decimal("-5")},
        {"status": "pending"},
        {"status": "approved"},  # decided without a decision
        {"decision_outcome": "approve"},  # submitted with a partial decision
        {
            "status": "approved",
            "decision_outcome": "reject",
            "decision_actor_id": "o",
            "decision_note": "r",
            "reason_codes": ["R01"],
            "decided_at": SUBMITTED_AT,
        },
        {"status": "in_review"},  # in review without an assignee
        {"status": "unknown"},
        {  # decided without reason codes
            "status": "rejected",
            "decision_outcome": "reject",
            "decision_actor_id": "o",
            "decision_note": "",
            "decided_at": SUBMITTED_AT,
        },
        {  # accepted without an offer or acceptance record
            "status": "offer_accepted",
            "decision_outcome": "approve",
            "decision_actor_id": "o",
            "decision_note": "",
            "reason_codes": ["A01"],
            "decided_at": SUBMITTED_AT,
        },
        {"offer": {}, "offer_expires_at": None},  # offer without expiry
    ],
)
def test_schema_rejects_invalid_rows(
    pg_store: PostgresOriginationStore, engine: Engine, overrides: dict[str, Any]
) -> None:
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(loan_applications.insert().values(**_raw_application(**overrides)))


def test_idempotency_response_round_trips_verbatim(pg_store: PostgresOriginationStore) -> None:
    # Key order and spacing are preserved: replay must return the original bytes.
    response = '{"status": "submitted", "amount":"5000000", "a": 1}'
    with pg_store.unit_of_work() as uow:
        uow.idempotency.put(
            "scope", "k", IdempotencyRecord(fingerprint="f", resource_id="r", response=response)
        )
        uow.commit()
    with pg_store.unit_of_work() as uow:
        assert uow.idempotency.get("scope", "k") == IdempotencyRecord(
            fingerprint="f", resource_id="r", response=response
        )


def test_after_conflict_a_fresh_unit_of_work_sees_the_winning_record(
    pg_store: PostgresOriginationStore,
) -> None:
    winner = IdempotencyRecord(fingerprint="f", resource_id="winner", response="{}")
    loser = IdempotencyRecord(fingerprint="f", resource_id="loser", response="{}")
    with pg_store.unit_of_work() as first, pg_store.unit_of_work() as second:
        first.idempotency.put("scope", "k", winner)
        second.idempotency.put("scope", "k", loser)
        first.commit()
        with pytest.raises(Conflict):
            second.commit()
        # The losing unit of work's transaction is rolled back and still usable for reads.
        assert second.idempotency.get("scope", "k") == winner
    with pg_store.unit_of_work() as fresh:
        assert fresh.idempotency.get("scope", "k") == winner


# --- Migration 0002 keeps existing rows ----------------------------------------------------


def test_0002_upgrades_rows_written_under_0001(
    pg_store: PostgresOriginationStore, engine: Engine
) -> None:
    from alembic import command

    config = alembic_config(engine.url.render_as_string(hide_password=False))
    command.downgrade(config, "0001")  # type: ignore[arg-type]
    submitted_id, decided_id = uuid4(), uuid4()
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO origination.loan_applications (id, borrower_id, product_id,"
                    " product_version, amount, currency, term_months, submitted_at, status,"
                    " decision_outcome, decision_actor_id, decision_reason, decided_at, version)"
                    " VALUES (:a, 'b-1', 'personal-loan', 1, 500000, 'UGX', 3, :at, 'submitted',"
                    " NULL, NULL, NULL, NULL, 1),"
                    " (:b, 'b-2', 'personal-loan', 1, 900000, 'UGX', 6, :at, 'approved',"
                    " 'approve', 'officer-1', 'Income verified', :at, 2)"
                ),
                {"a": submitted_id, "b": decided_id, "at": SUBMITTED_AT},
            )
    finally:
        command.upgrade(config, "head")  # type: ignore[arg-type]

    legacy_open, legacy_decided = load(pg_store, submitted_id), load(pg_store, decided_id)
    assert legacy_open.status == "submitted" and legacy_open.applicant is None
    assert legacy_open.sla_due_at == SUBMITTED_AT
    assert legacy_decided.status == "approved" and legacy_decided.offer is None
    assert legacy_decided.decision is not None
    assert legacy_decided.decision.note == "Income verified"
    assert legacy_decided.decision.reason_codes == ()


def test_identity_migration_matches_adapter_table_definitions(engine: Engine) -> None:
    from lending.identity.infrastructure.postgres import metadata as identity_metadata

    with engine.connect() as conn:
        context = MigrationContext.configure(
            conn,
            opts={
                "include_schemas": True,
                "include_name": lambda name, type_, _: type_ != "schema" or name == "identity",
            },
        )
        assert compare_metadata(context, identity_metadata) == []


# --- Migration 0006 and day terms (ADR 0007) -----------------------------------------------


def quick_loan_v1() -> ProductTerms:
    # Placeholder "Quick loan" shape (ADR 0007); a test fixture, not lending policy.
    return ProductTerms(
        product_id="quick-loan",
        version=1,
        min_amount=Money.of("50000", "UGX"),
        max_amount=Money.of("2000000", "UGX"),
        term_unit="day",
        allowed_terms=(7, 14, 30),
        open_for_applications=True,
        monthly_interest_rate=Decimal("2.5"),
        interest_basis="flat",
    )


def test_day_term_application_and_offer_round_trip(
    pg_store: PostgresOriginationStore,
    clock: FixedClock,
    personal_loan_v1: ProductTerms,
    borrower: Actor,
    officer: Actor,
) -> None:
    service = make_origination_service(
        uow_factory=pg_store.unit_of_work,
        catalog=InMemoryProductCatalog([personal_loan_v1, quick_loan_v1()]),
        clock=clock,
    )
    view = service.submit(
        borrower,
        submit_cmd(product_id="quick-loan", amount="100000", term=14, term_unit="day"),
    )
    clock.current += timedelta(hours=1)
    decided = service.decide(officer, decide_cmd(view.id))

    stored = load(pg_store, UUID(view.id))
    assert (stored.term, stored.term_unit) == (14, "day")
    assert stored.offer is not None
    assert (stored.offer.quote.term, stored.offer.quote.term_unit) == (14, "day")
    assert stored.offer.quote.total_repayable == Money.of("101167", "UGX")
    assert decided.offer is not None and decided.offer.quote.term_unit == "day"
    assert service.get(officer, view.id) == decided


def test_schema_rejects_an_unknown_term_unit(
    pg_store: PostgresOriginationStore, engine: Engine
) -> None:
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(loan_applications.insert().values(**_raw_application(term_unit="week")))


def test_0006_turns_term_months_into_month_terms_and_keeps_offers(
    pg_store: PostgresOriginationStore,
    pg_service: OriginationService,
    engine: Engine,
    borrower: Actor,
    officer: Actor,
    clock: FixedClock,
) -> None:
    from alembic import command

    view = pg_service.submit(borrower, submit_cmd())
    clock.current += timedelta(hours=1)
    approved = pg_service.decide(officer, decide_cmd(view.id))
    config = alembic_config(engine.url.render_as_string(hide_password=False))
    command.downgrade(config, "0005")  # type: ignore[arg-type]
    try:
        with engine.connect() as conn:
            row = conn.execute(
                text(
                    "SELECT term_months, offer -> 'quote' ? 'term' AS has_term"
                    " FROM origination.loan_applications WHERE id = :id"
                ),
                {"id": UUID(view.id)},
            ).one()
        assert (row.term_months, row.has_term) == (6, False)
    finally:
        command.upgrade(config, "head")  # type: ignore[arg-type]

    stored = load(pg_store, UUID(view.id))
    assert (stored.term, stored.term_unit) == (6, "month")
    assert stored.offer is not None and stored.offer.quote.term == 6
    assert pg_service.get(officer, view.id) == approved


def test_0006_downgrade_refuses_while_day_terms_exist(
    pg_store: PostgresOriginationStore, engine: Engine
) -> None:
    from alembic import command

    with engine.begin() as conn:
        conn.execute(
            loan_applications.insert().values(**_raw_application(term=14, term_unit="day"))
        )
    config = alembic_config(engine.url.render_as_string(hide_password=False))
    try:
        with pytest.raises(RuntimeError, match="day terms"):
            command.downgrade(config, "0005")  # type: ignore[arg-type]
        with engine.connect() as conn:
            # 0007 was undone, but 0006 refused and rolled back.
            version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
        assert version == "0006"
    finally:
        command.upgrade(config, "head")  # type: ignore[arg-type]
