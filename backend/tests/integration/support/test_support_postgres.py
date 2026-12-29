"""The support schema matches the adapter, and the database backs up the domain rules."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import uuid4

import pytest

pytest.importorskip("testcontainers.postgres")

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Engine, MetaData, insert
from sqlalchemy.exc import IntegrityError

from lending.shared.application.errors import Conflict
from lending.support.domain.ticket import Category, Ticket
from lending.support.infrastructure.assistant_postgres import metadata as assistant_metadata
from lending.support.infrastructure.postgres import PostgresSupportStore, metadata, tickets
from tests.integration.conftest import truncate_all

pytestmark = pytest.mark.postgres
AT = datetime(2026, 11, 12, tzinfo=UTC)


@pytest.fixture
def clean(engine: Engine) -> Engine:
    truncate_all(engine)
    return engine


def test_support_migration_matches_adapter_table_definitions(engine: Engine) -> None:
    combined = MetaData(schema="support")
    for source in (metadata, assistant_metadata):
        for table in source.tables.values():
            table.to_metadata(combined)
    with engine.connect() as conn:
        context = MigrationContext.configure(
            conn,
            opts={
                "include_schemas": True,
                "include_name": lambda name, type_, _: type_ != "schema" or name == "support",
            },
        )
        assert compare_metadata(context, combined) == []


def _row(**overrides: object) -> dict[str, object]:
    row: dict[str, object] = {
        "id": uuid4(),
        "reference": "LW-ABC123",
        "borrower_id": "b-1",
        "category": "loan",
        "subject": "Hello",
        "status": "open",
        "created_at": AT,
        "updated_at": AT,
        "borrower_read_seq": 0,
        "staff_read_seq": 0,
        "version": 1,
    }
    row.update(overrides)
    return row


@pytest.mark.parametrize(
    "row",
    [
        _row(reference="LW-abc123"),
        _row(category="complaint"),
        _row(status="pending"),
        _row(subject="Hi"),
    ],
)
def test_the_database_refuses_invalid_tickets(clean: Engine, row: dict[str, object]) -> None:
    with clean.begin() as conn, pytest.raises(IntegrityError):
        conn.execute(insert(tickets).values(**row))


def _ticket(reference: str, borrower_id: str = "b-1") -> Ticket:
    ticket = Ticket.open(
        ticket_id=uuid4(),
        reference=reference,
        borrower_id=borrower_id,
        category=Category.OTHER,
        subject="Hello",
        message="Hi",
        at=AT,
    )
    ticket.pull_events()
    return ticket


def test_a_taken_reference_is_a_conflict(clean: Engine) -> None:
    store = PostgresSupportStore(clean)
    with store.unit_of_work() as uow:
        uow.tickets.add(_ticket("LW-SAME01"))
        uow.commit()
    with store.unit_of_work() as uow:
        assert uow.tickets.reference_taken("LW-SAME01")
        uow.tickets.add(_ticket("LW-SAME01", "b-2"))
        with pytest.raises(Conflict):
            uow.commit()


def test_the_open_ticket_limit_holds_without_the_service_check(clean: Engine) -> None:
    store = PostgresSupportStore(clean)
    for n in range(3):
        with store.unit_of_work() as uow:
            uow.tickets.add(_ticket(f"LW-LIMIT{n}"))
            uow.commit()
    with store.unit_of_work() as uow:
        uow.tickets.add(_ticket("LW-LIMIT3"))
        with pytest.raises(Conflict):
            uow.commit()


def test_a_stale_update_is_a_conflict(clean: Engine) -> None:
    store = PostgresSupportStore(clean)
    ticket = _ticket("LW-STALE1")
    with store.unit_of_work() as uow:
        uow.tickets.add(ticket)
        uow.commit()
    with store.unit_of_work() as first, store.unit_of_work() as second:
        a = first.tickets.get(ticket.id)
        b = second.tickets.get(ticket.id)
        assert a is not None and b is not None
        a.reply_from_staff("ops-1", None, "One", AT)
        first.tickets.update(a)
        first.commit()
        b.post_from_borrower("Two", AT)
        second.tickets.update(b)
        with pytest.raises(Conflict):
            second.commit()
    with store.unit_of_work() as uow:
        stored = uow.tickets.get(ticket.id)
        assert stored is not None
        assert [m.body for m in stored.messages][-1] == "One"
