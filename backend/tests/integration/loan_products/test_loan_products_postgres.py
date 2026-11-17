"""Migration 0009 and the PostgreSQL loan products store: products survive restarts.

Rates, fees and bounds here are TEST FIXTURES, not approved lending policy.
"""

from __future__ import annotations

import io
from collections.abc import Iterator
from datetime import timedelta

import pytest

pytest.importorskip("testcontainers.postgres")

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Engine, inspect, text
from sqlalchemy.exc import IntegrityError

from lending.loan_products.application.commands import ReviseDraft
from lending.loan_products.application.service import LoanProductService, to_terms
from lending.loan_products.domain.loan_product import LoanProduct
from lending.loan_products.infrastructure.postgres import (
    PostgresLoanProductStore,
    metadata,
    product_versions,
    products,
)
from lending.main import cli, seed_placeholder_command
from lending.shared.application.errors import Conflict
from lending.shared.application.security import Actor, Role
from tests.integration.conftest import alembic_config, truncate_all
from tests.support import FixedClock

from .test_loan_product_service import PRODUCT, draft_cmd, fixture_terms, publish_cmd, retire_cmd

pytestmark = pytest.mark.postgres

MAKER = Actor("pm-maker", frozenset({Role.PRODUCT_MANAGER}))
EDITOR = Actor("pm-editor", frozenset({Role.PRODUCT_MANAGER}))
CHECKER = Actor("pm-checker", frozenset({Role.PRODUCT_APPROVER, Role.PRODUCT_MANAGER}))


@pytest.fixture
def store(engine: Engine) -> Iterator[PostgresLoanProductStore]:
    truncate_all(engine)
    yield PostgresLoanProductStore(engine)
    truncate_all(engine)


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock()


def service_on(store: PostgresLoanProductStore, clock: FixedClock) -> LoanProductService:
    return LoanProductService(uow_factory=store.unit_of_work, clock=clock)


def count(engine: Engine, table: str) -> int:
    with engine.connect() as conn:
        return int(conn.execute(text(f"SELECT count(*) FROM loan_products.{table}")).scalar_one())


def test_schema_matches_adapter_tables(engine: Engine) -> None:
    with engine.connect() as conn:
        context = MigrationContext.configure(
            conn,
            opts={
                "include_schemas": True,
                "include_name": lambda name, type_, _: type_ != "schema" or name == "loan_products",
            },
        )
        assert compare_metadata(context, metadata) == []


def test_full_lifecycle_round_trips_through_a_restart(
    engine: Engine, store: PostgresLoanProductStore, clock: FixedClock
) -> None:
    service = service_on(store, clock)
    service.draft_version(MAKER, draft_cmd())
    service.revise_draft(
        EDITOR,
        ReviseDraft(
            idempotency_key="rev-1",
            product_id=PRODUCT,
            version=1,
            terms=fixture_terms(monthly_interest_rate="2.25"),
        ),
    )
    clock.current += timedelta(minutes=1)
    service.publish_version(CHECKER, publish_cmd())
    clock.current += timedelta(minutes=1)
    service.draft_version(MAKER, draft_cmd(key="draft-2", monthly_interest_rate="2.0"))
    clock.current += timedelta(minutes=1)
    service.publish_version(CHECKER, publish_cmd(version=2, key="pub-2", reference="POL-2"))
    clock.current += timedelta(minutes=1)
    service.retire_version(CHECKER, retire_cmd(version=1))
    before = service.get_product(CHECKER, PRODUCT)
    terms_before = service.get_terms(PRODUCT, 2)

    # A new process: fresh store and service over the same database.
    restarted = service_on(PostgresLoanProductStore(engine), clock)
    assert restarted.get_product(CHECKER, PRODUCT) == before
    assert restarted.get_terms(PRODUCT, 2) == terms_before
    assert [p.product_id for p in restarted.list_published()] == [PRODUCT]
    [v1, v2] = before.versions
    assert (v1.status, v2.status) == ("retired", "published")
    assert terms_before.monthly_interest_rate == "2.0000"
    assert [(f.name, f.kind, f.value) for f in terms_before.fees] == [
        ("processing", "percentage", "1.5000"),
        ("insurance", "fixed", "10000"),
    ]
    with engine.connect() as conn:
        authors = conn.execute(
            text("SELECT authors FROM loan_products.product_versions WHERE number = 1")
        ).scalar_one()
        events = [
            r.event_type
            for r in conn.execute(text("SELECT event_type FROM loan_products.outbox ORDER BY id"))
        ]
    assert sorted(authors) == ["pm-editor", "pm-maker"]
    assert len(events) == 6


def test_idempotent_replay_writes_nothing_new(
    engine: Engine, store: PostgresLoanProductStore, clock: FixedClock
) -> None:
    service = service_on(store, clock)
    first = service.draft_version(MAKER, draft_cmd())
    again = service_on(PostgresLoanProductStore(engine), clock).draft_version(MAKER, draft_cmd())
    assert again == first
    assert count(engine, "outbox") == 1
    assert count(engine, "product_versions") == 1


def test_stale_write_is_rejected(store: PostgresLoanProductStore, clock: FixedClock) -> None:
    service_on(store, clock).draft_version(MAKER, draft_cmd())
    with store.unit_of_work() as first, store.unit_of_work() as second:
        a = first.products.get(PRODUCT)
        b = second.products.get(PRODUCT)
        assert a is not None and b is not None
        a.publish(1, approver_id="pm-checker", approval_reference="X", published_at=clock.now())
        first.products.update(a)
        first.commit()
        b.publish(1, approver_id="pm-checker", approval_reference="Y", published_at=clock.now())
        second.products.update(b)
        with pytest.raises(Conflict):
            second.commit()


def test_concurrent_creation_of_the_same_product_conflicts(
    store: PostgresLoanProductStore, clock: FixedClock
) -> None:
    def new() -> LoanProduct:
        return LoanProduct.create(
            id=PRODUCT, terms=to_terms(fixture_terms()), drafted_by="pm", drafted_at=clock.now()
        )

    with store.unit_of_work() as first, store.unit_of_work() as second:
        first.products.add(new())
        second.products.add(new())
        first.commit()
        with pytest.raises(Conflict):
            second.commit()


def test_uncommitted_unit_of_work_leaves_no_trace(
    engine: Engine, store: PostgresLoanProductStore, clock: FixedClock
) -> None:
    with store.unit_of_work() as uow:
        uow.products.add(
            LoanProduct.create(
                id=PRODUCT, terms=to_terms(fixture_terms()), drafted_by="pm", drafted_at=clock.now()
            )
        )
    assert count(engine, "products") == 0


def test_database_rejects_self_approval(
    engine: Engine, store: PostgresLoanProductStore, clock: FixedClock
) -> None:
    service_on(store, clock).draft_version(MAKER, draft_cmd())
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(
            product_versions.update()
            .where(product_versions.c.product_id == PRODUCT)
            .values(
                status="published",
                approver_id="pm-maker",
                approval_reference="SELF",
                approved_at=clock.now(),
                open_for_applications=True,
            )
        )
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(products.insert().values(id="Bad Id", version=1))


def test_0009_downgrades_and_upgrades(engine: Engine, store: PostgresLoanProductStore) -> None:
    from alembic import command

    config = alembic_config(engine.url.render_as_string(hide_password=False))
    command.downgrade(config, "0008")  # type: ignore[arg-type]
    try:
        assert "loan_products" not in inspect(engine).get_schema_names()
    finally:
        command.upgrade(config, "head")  # type: ignore[arg-type]
    assert set(inspect(engine).get_table_names(schema="loan_products")) == {
        "products",
        "product_versions",
        "outbox",
        "idempotency_keys",
    }


def test_0009_downgrade_refuses_while_products_exist(
    engine: Engine, store: PostgresLoanProductStore, clock: FixedClock
) -> None:
    from alembic import command

    service_on(store, clock).draft_version(MAKER, draft_cmd())
    config = alembic_config(engine.url.render_as_string(hide_password=False))
    try:
        with pytest.raises(RuntimeError, match="still holds products"):
            command.downgrade(config, "0008")  # type: ignore[arg-type]
        assert count(engine, "products") == 1
    finally:
        # Later migrations were undone on the way down; restore head for the next tests.
        command.upgrade(config, "head")  # type: ignore[arg-type]


# --- seed-placeholder-products ---------------------------------------------------------------


def test_seed_placeholder_products_is_idempotent(
    engine: Engine, store: PostgresLoanProductStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("DATABASE_URL", engine.url.render_as_string(hide_password=False))
    first, second = io.StringIO(), io.StringIO()
    assert seed_placeholder_command(first) == 0
    assert seed_placeholder_command(second) == 0

    assert "PLACEHOLDER" in first.getvalue() and "PLACEHOLDER" in second.getvalue()
    assert "products published: personal-loan, quick-loan" in first.getvalue()
    assert "limit policy: placeholder published" in first.getvalue()
    assert "none (already present)" in second.getvalue()
    assert "unchanged" in second.getvalue()

    with engine.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT product_id, drafted_by, approver_id, terms->>'term_unit' AS unit,"
                " terms->'allowed_terms' AS allowed, terms->>'repayment_style' AS style"
                " FROM loan_products.product_versions ORDER BY product_id"
            )
        ).all()
        policy = conn.execute(
            text("SELECT author_id, approver_id FROM credit.limit_policy_versions")
        ).one()
    assert [(r.product_id, r.drafted_by, r.approver_id) for r in rows] == [
        ("personal-loan", "system-seed", "system-seed-approver"),
        ("quick-loan", "system-seed", "system-seed-approver"),
    ]
    personal, quick = rows
    assert (personal.unit, personal.allowed, personal.style) == (
        "month",
        list(range(3, 13)),
        "monthly_instalments",
    )
    assert (quick.unit, quick.allowed, quick.style) == ("day", [61, 75, 90], "single")
    assert tuple(policy) == ("system-seed", "system-seed-approver")


def test_seed_placeholder_products_needs_a_database(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert cli(["seed-placeholder-products"]) == 2
