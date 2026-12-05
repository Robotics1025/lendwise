"""The privacy schema matches the adapter, and the database backs up the domain rules."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

pytest.importorskip("testcontainers.postgres")

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Engine, insert
from sqlalchemy.exc import IntegrityError

from lending.privacy.domain.data_request import DataRequest, Outcome, RequestKind
from lending.privacy.infrastructure.postgres import PostgresPrivacyStore, data_requests, metadata
from lending.shared.application.errors import Conflict
from tests.integration.conftest import truncate_all

pytestmark = pytest.mark.postgres
AT = datetime(2026, 11, 11, tzinfo=UTC)


@pytest.fixture
def clean(engine: Engine) -> Engine:
    truncate_all(engine)
    return engine


def test_privacy_migration_matches_adapter_table_definitions(engine: Engine) -> None:
    with engine.connect() as conn:
        context = MigrationContext.configure(
            conn,
            opts={
                "include_schemas": True,
                "include_name": lambda name, type_, _: type_ != "schema" or name == "privacy",
            },
        )
        assert compare_metadata(context, metadata) == []


def _row(**overrides: object) -> dict[str, object]:
    row: dict[str, object] = {
        "id": uuid4(),
        "borrower_id": "b-1",
        "kind": "access",
        "status": "received",
        "created_at": AT,
        "due_at": AT + timedelta(days=30),
        "version": 1,
    }
    row.update(overrides)
    return row


@pytest.mark.parametrize(
    "row",
    [
        _row(kind="erase"),
        _row(status="completed"),  # decided without who, when and a note
        _row(decided_at=AT, decided_by="ops", note="x"),  # still open but decided
        _row(details="x" * 1001),
    ],
)
def test_schema_rejects_invalid_rows(clean: Engine, row: dict[str, object]) -> None:
    with pytest.raises(IntegrityError), clean.begin() as conn:
        conn.execute(insert(data_requests).values(**row))


def test_schema_allows_one_open_request_per_borrower_and_kind(clean: Engine) -> None:
    with clean.begin() as conn:
        conn.execute(insert(data_requests).values(**_row()))
        conn.execute(insert(data_requests).values(**_row(kind="deletion")))
        conn.execute(
            insert(data_requests).values(
                **_row(status="completed", decided_at=AT, decided_by="ops", note="done")
            )
        )
    with pytest.raises(IntegrityError), clean.begin() as conn:
        conn.execute(insert(data_requests).values(**_row()))


def test_parallel_submits_of_one_kind_conflict_at_commit(clean: Engine) -> None:
    store = PostgresPrivacyStore(clean)
    with store.unit_of_work() as first, store.unit_of_work() as second:
        first.data_requests.add(DataRequest.receive(uuid4(), "b-1", RequestKind.ACCESS, None, AT))
        second.data_requests.add(DataRequest.receive(uuid4(), "b-1", RequestKind.ACCESS, None, AT))
        first.commit()
        with pytest.raises(Conflict):
            second.commit()


def test_a_stale_decision_conflicts(clean: Engine) -> None:
    store = PostgresPrivacyStore(clean)
    request = DataRequest.receive(uuid4(), "b-1", RequestKind.ACCESS, None, AT)
    with store.unit_of_work() as uow:
        uow.data_requests.add(request)
        uow.commit()
    with store.unit_of_work() as a, store.unit_of_work() as b:
        mine = a.data_requests.get(request.id)
        theirs = b.data_requests.get(request.id)
        assert mine is not None and theirs is not None
        mine.decide(Outcome.COMPLETED, "done", "ops-1", AT)
        theirs.decide(Outcome.REFUSED, "no", "ops-2", AT)
        a.data_requests.update(mine)
        a.commit()
        b.data_requests.update(theirs)
        with pytest.raises(Conflict):
            b.commit()
