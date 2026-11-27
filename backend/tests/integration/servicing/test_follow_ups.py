"""Collections follow-up on late loans (ADR 0031): notes, promises and who is on each loan.

Runs on the in-memory store and on PostgreSQL. Amounts are TEST FIXTURES, not lending policy.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from datetime import date, timedelta
from pathlib import Path
from typing import TYPE_CHECKING

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from fastapi.testclient import TestClient

from lending.main import _compose
from lending.servicing.application.follow_ups import (
    FollowUpService,
    FollowUpStore,
    RecordFollowUp,
)
from lending.servicing.application.ports import UnitOfWork
from lending.servicing.infrastructure.follow_up_store import InMemoryFollowUpStore
from lending.shared.application.errors import InvalidRequest, NotFound, PermissionDenied
from lending.shared.application.security import Actor, Role
from lending.shared.domain.model import DomainError
from tests.servicing_support import BORROWER, Harness, offer

from .test_staff_reads import TEN_DAYS_LATE

if TYPE_CHECKING:
    from sqlalchemy import Engine

OFFICER = Actor("officer-1", frozenset({Role.LOAN_OFFICER}), display_name="Officer One")
OFFICER_2 = Actor("officer-2", frozenset({Role.LOAN_OFFICER}))
MANAGER = Actor("manager-1", frozenset({Role.CREDIT_MANAGER}))
AUDITOR = Actor("auditor-1", frozenset({Role.AUDITOR}))
ME = Actor(BORROWER, frozenset({Role.BORROWER}))
PRODUCT = Actor("pm-1", frozenset({Role.PRODUCT_MANAGER}))


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.postgres)])
def store(request: pytest.FixtureRequest) -> Iterator[FollowUpStore]:
    if request.param == "memory":
        yield InMemoryFollowUpStore()
        return
    from sqlalchemy import text

    from lending.servicing.infrastructure.follow_up_store import PostgresFollowUpStore

    engine: Engine = request.getfixturevalue("engine")
    with engine.begin() as conn:
        conn.execute(text("TRUNCATE servicing.follow_ups, servicing.loan_assignments"))
    yield PostgresFollowUpStore(engine)


def late_loan(
    servicing_uow: Callable[[], UnitOfWork], store: FollowUpStore
) -> tuple[Harness, FollowUpService, str]:
    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    [loan] = h.service.list_loans(OFFICER, None, borrower_id=BORROWER)
    h.clock.current = TEN_DAYS_LATE
    return h, FollowUpService(uow_factory=servicing_uow, store=store, clock=h.clock), loan.id


def test_a_call_with_a_promise_is_kept_when_the_borrower_pays(
    servicing_uow: Callable[[], UnitOfWork], store: FollowUpStore
) -> None:
    h, service, loan_id = late_loan(servicing_uow, store)
    view = service.record(
        OFFICER,
        loan_id,
        RecordFollowUp(
            channel="call",
            outcome="reached",
            reason="waiting_for_income",
            note="Paid on Friday",
            promise_amount="20000",
            promise_by=date(2026, 12, 13),
        ),
    )
    [item] = view.items
    assert (item.channel, item.outcome, item.reason, item.author_name) == (
        "call",
        "reached",
        "waiting_for_income",
        "Officer One",
    )
    assert view.promise is not None and view.promise.state == "waiting"

    h.clock.current += timedelta(hours=1)
    h.service.repay(ME, loan_id, "20000", "key-00000020")
    kept = service.for_loan(AUDITOR, loan_id)
    assert kept.promise is not None
    assert (kept.promise.state, kept.promise.paid_since) == ("kept", "20000")


def test_a_promise_that_passes_unpaid_is_broken(
    servicing_uow: Callable[[], UnitOfWork], store: FollowUpStore
) -> None:
    h, service, loan_id = late_loan(servicing_uow, store)
    service.record(
        OFFICER,
        loan_id,
        RecordFollowUp(
            channel="call", outcome="reached", promise_amount="20000", promise_by=date(2026, 12, 12)
        ),
    )
    h.clock.current += timedelta(days=2)
    view = service.for_loan(OFFICER, loan_id)
    assert view.promise is not None and view.promise.state == "broken"


def test_newest_first_and_a_summary_per_loan(
    servicing_uow: Callable[[], UnitOfWork], store: FollowUpStore
) -> None:
    h, service, loan_id = late_loan(servicing_uow, store)
    service.record(OFFICER, loan_id, RecordFollowUp(channel="call", outcome="no_answer"))
    h.clock.current += timedelta(minutes=5)
    service.record(OFFICER, loan_id, RecordFollowUp(channel="sms", outcome="reached", note="sent"))
    view = service.for_loan(OFFICER, loan_id)
    assert [i.channel for i in view.items] == ["sms", "call"]
    [summary] = service.summaries(OFFICER, [loan_id])
    assert (summary.last_channel, summary.last_outcome, summary.promise) == ("sms", "reached", None)


def test_taking_a_loan_and_a_manager_moving_it(
    servicing_uow: Callable[[], UnitOfWork], store: FollowUpStore
) -> None:
    _, service, loan_id = late_loan(servicing_uow, store)
    taken = service.assign(OFFICER, loan_id, OFFICER.id, None)
    assert taken.assignee is not None
    assert (taken.assignee.staff_id, taken.assignee.staff_name) == ("officer-1", "Officer One")
    with pytest.raises(PermissionDenied):
        service.assign(OFFICER, loan_id, "officer-2", "Officer Two")
    moved = service.assign(MANAGER, loan_id, "officer-2", "Officer Two")
    assert moved.assignee is not None and moved.assignee.staff_id == "officer-2"
    [summary] = service.summaries(AUDITOR, [loan_id])
    assert summary.assignee is not None and summary.assignee.staff_name == "Officer Two"
    assert service.assign(OFFICER_2, loan_id, None, None).assignee is None


def test_who_may_read_and_write(
    servicing_uow: Callable[[], UnitOfWork], store: FollowUpStore
) -> None:
    _, service, loan_id = late_loan(servicing_uow, store)
    note = RecordFollowUp(channel="note", note="Visited the market stall")
    for outsider in (ME, PRODUCT):
        with pytest.raises(PermissionDenied):
            service.for_loan(outsider, loan_id)
    for reader_only in (AUDITOR, ME, PRODUCT):
        with pytest.raises(PermissionDenied):
            service.record(reader_only, loan_id, note)
        with pytest.raises(PermissionDenied):
            service.assign(reader_only, loan_id, reader_only.id, None)


def test_bad_requests(servicing_uow: Callable[[], UnitOfWork], store: FollowUpStore) -> None:
    _, service, loan_id = late_loan(servicing_uow, store)
    with pytest.raises(NotFound):
        service.for_loan(OFFICER, "not-a-loan")
    with pytest.raises(NotFound):
        service.record(
            OFFICER, "00000000-0000-4000-8000-00000000dead", RecordFollowUp("note", note="x")
        )
    with pytest.raises(InvalidRequest, match="channel"):
        service.record(OFFICER, loan_id, RecordFollowUp(channel="fax", note="x"))
    with pytest.raises(InvalidRequest, match="both"):
        service.record(
            OFFICER, loan_id, RecordFollowUp(channel="call", outcome="reached", promise_amount="5")
        )
    with pytest.raises(DomainError):
        service.record(OFFICER, loan_id, RecordFollowUp(channel="call"))


@pytest.mark.postgres
def test_migrations_match_servicing_table_definitions(engine: Engine) -> None:
    from lending.servicing.infrastructure import follow_up_store  # noqa: F401
    from lending.servicing.infrastructure.postgres import metadata

    with engine.connect() as conn:
        context = MigrationContext.configure(
            conn,
            opts={
                "include_schemas": True,
                "include_name": lambda name, type_, _: type_ != "schema" or name == "servicing",
            },
        )
        assert compare_metadata(context, metadata) == []


# --- HTTP ----------------------------------------------------------------------------------

OFFICER_H = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "loan_officer"}
AUDITOR_H = {"X-Dev-Actor-Id": "auditor-1", "X-Dev-Actor-Roles": "auditor"}


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[TestClient]:
    monkeypatch.delenv("LENDING_FAKE_MOBILE_MONEY", raising=False)
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    monkeypatch.setenv("LENDING_ENV", "development")
    app = _compose(
        engine=None,
        dev_headers=True,
        seed_fixtures=True,
        seed_demo=True,
        kyc_default="filesystem",
        fake_sms=True,
        fake_mobile_money=True,
    )
    with TestClient(app) as test_client:
        yield test_client


def test_follow_ups_over_http(client: TestClient) -> None:
    [loan] = client.get("/v1/loans", headers=OFFICER_H).json()
    url = f"/v1/loans/{loan['id']}/follow-ups"
    assert client.get(url, headers=OFFICER_H).json()["items"] == []

    made = client.post(url, headers=OFFICER_H, json={"channel": "note", "note": "Shop closed"})
    assert made.status_code == 201
    assert made.json()["items"][0]["note"] == "Shop closed"
    assert (
        client.post(url, headers=AUDITOR_H, json={"channel": "note", "note": "x"}).status_code
        == 403
    )
    assert client.post(url, headers=OFFICER_H, json={"channel": "call"}).status_code in (400, 422)

    taken = client.put(
        f"/v1/loans/{loan['id']}/assignee", headers=OFFICER_H, json={"staff_id": "officer-1"}
    )
    assert taken.status_code == 200 and taken.json()["assignee"]["staff_id"] == "officer-1"

    summaries = client.get(f"/v1/follow-ups?loan_id={loan['id']}", headers=AUDITOR_H).json()
    assert [(s["loan_id"], s["last_channel"]) for s in summaries] == [(loan["id"], "note")]
