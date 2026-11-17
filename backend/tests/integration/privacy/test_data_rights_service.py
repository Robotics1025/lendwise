"""Data-rights requests through the application service, on memory and PostgreSQL."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest

from lending.privacy.application.errors import OpenRequestExists
from lending.privacy.application.ports import UnitOfWork
from lending.privacy.application.service import DataRightsService
from lending.privacy.domain.data_request import InvalidDataRequest
from lending.shared.application.errors import (
    IdempotencyConflict,
    InvalidRequest,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.security import Actor, Role
from lending.shared.domain.model import StateConflict

T0 = datetime(2026, 11, 11, 8, 0, tzinfo=UTC)
BORROWER = Actor("borrower-1", frozenset({Role.BORROWER}))
OTHER = Actor("borrower-2", frozenset({Role.BORROWER}))
OPS = Actor("ops-1", frozenset({Role.OPERATIONS}))
ADMIN = Actor("admin-1", frozenset({Role.ADMIN}))
AUDITOR = Actor("auditor-1", frozenset({Role.AUDITOR}))
OFFICER = Actor("officer-1", frozenset({Role.LOAN_OFFICER}))


class Clock:
    def __init__(self) -> None:
        self.at = T0

    def now(self) -> datetime:
        return self.at


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def service(privacy_uow: Callable[[], UnitOfWork], clock: Clock) -> DataRightsService:
    return DataRightsService(uow_factory=privacy_uow, clock=clock)


def test_a_borrower_submits_a_request_due_in_thirty_days(service: DataRightsService) -> None:
    view = service.submit(BORROWER, "access", "Send me a copy", None)
    assert (view.kind, view.status, view.details) == ("access", "received", "Send me a copy")
    assert view.created_at == T0.isoformat()
    assert view.due_at == (T0 + timedelta(days=30)).isoformat()
    assert view.retention_notice is None
    assert service.my_requests(BORROWER) == [view]
    assert service.my_requests(OTHER) == []


def test_a_deletion_request_explains_loan_records_are_kept(service: DataRightsService) -> None:
    view = service.submit(BORROWER, "deletion", None, None)
    assert view.retention_notice is not None and "loan records" in view.retention_notice


def test_one_open_request_per_kind(service: DataRightsService) -> None:
    first = service.submit(BORROWER, "correction", "My date of birth is wrong", None)
    with pytest.raises(OpenRequestExists) as error:
        service.submit(BORROWER, "correction", "again", None)
    assert error.value.request_id == first.id
    # Another kind, or another borrower, is fine.
    service.submit(BORROWER, "withdraw_consent", "marketing", None)
    service.submit(OTHER, "correction", None, None)


def test_a_new_request_of_a_kind_is_allowed_once_the_last_is_decided(
    service: DataRightsService, clock: Clock
) -> None:
    first = service.submit(BORROWER, "access", None, None)
    service.decide(OPS, first.id, "completed", "Sent", "key-00001-auto")
    clock.at = T0 + timedelta(minutes=1)
    second = service.submit(BORROWER, "access", None, None)
    assert second.id != first.id
    assert [v.id for v in service.my_requests(BORROWER)] == [second.id, first.id]


def test_an_idempotency_key_replays_the_first_response(service: DataRightsService) -> None:
    first = service.submit(BORROWER, "access", "copy", "key-00000001")
    again = service.submit(BORROWER, "access", "copy", "key-00000001")
    assert again == first
    with pytest.raises(IdempotencyConflict):
        service.submit(BORROWER, "deletion", None, "key-00000001")
    assert len(service.my_requests(BORROWER)) == 1


def test_unknown_kinds_and_long_details_are_rejected(service: DataRightsService) -> None:
    with pytest.raises(InvalidRequest):
        service.submit(BORROWER, "erase_everything", None, None)
    with pytest.raises(InvalidDataRequest):
        service.submit(BORROWER, "access", "x" * 1001, None)


def test_only_borrowers_submit_and_read_their_own(service: DataRightsService) -> None:
    for actor in (OPS, ADMIN, AUDITOR):
        with pytest.raises(PermissionDenied):
            service.submit(actor, "access", None, None)
        with pytest.raises(PermissionDenied):
            service.my_requests(actor)


def test_staff_list_by_status_soonest_due_first(service: DataRightsService, clock: Clock) -> None:
    older = service.submit(BORROWER, "access", None, None)
    clock.at = T0 + timedelta(days=1)
    newer = service.submit(OTHER, "access", None, None)
    for reader in (OPS, ADMIN, AUDITOR):
        assert [v.id for v in service.list_requests(reader, None)] == [older.id, newer.id]
    service.decide(ADMIN, older.id, "completed", "done", "key-00002-auto")
    assert [v.id for v in service.list_requests(AUDITOR, "received")] == [newer.id]
    assert [v.id for v in service.list_requests(AUDITOR, "completed")] == [older.id]
    with pytest.raises(InvalidRequest):
        service.list_requests(OPS, "lost")


def test_staff_see_who_decided_and_overdue_requests(
    service: DataRightsService, clock: Clock
) -> None:
    request = service.submit(BORROWER, "access", None, None)
    clock.at = T0 + timedelta(days=31)
    [late] = service.list_requests(OPS, None)
    assert late.overdue and late.borrower_id == BORROWER.id and late.decided_by is None
    decided = service.decide(
        OPS, request.id, "refused", "We could not confirm it is you", "key-00003-auto"
    )
    assert (decided.status, decided.decided_by, decided.overdue) == ("refused", "ops-1", False)
    [mine] = service.my_requests(BORROWER)
    assert (mine.status, mine.note) == ("refused", "We could not confirm it is you")


def test_only_admin_and_operations_decide(service: DataRightsService) -> None:
    request = service.submit(BORROWER, "access", None, None)
    for actor in (AUDITOR, OFFICER, BORROWER):
        with pytest.raises(PermissionDenied):
            service.decide(actor, request.id, "completed", "done", "key-00004-auto")
    with pytest.raises(PermissionDenied):
        service.list_requests(OFFICER, None)
    with pytest.raises(PermissionDenied):
        service.list_requests(BORROWER, None)


def test_a_decision_is_final_and_unknown_ids_are_not_found(service: DataRightsService) -> None:
    request = service.submit(BORROWER, "access", None, None)
    service.decide(OPS, request.id, "completed", "done", "key-00005-auto")
    with pytest.raises(StateConflict):
        service.decide(OPS, request.id, "refused", "no", "key-00006-auto")
    with pytest.raises(NotFound):
        service.decide(OPS, "not-a-uuid", "completed", "done", "key-00007-auto")
    with pytest.raises(NotFound):
        service.decide(
            OPS, "00000000-0000-4000-8000-000000000000", "completed", "done", "key-00008-auto"
        )
    with pytest.raises(InvalidRequest):
        service.decide(OPS, request.id, "maybe", "done", "key-00009-auto")


def test_every_change_is_audited(
    service: DataRightsService, privacy_uow: Callable[[], UnitOfWork]
) -> None:
    request = service.submit(BORROWER, "deletion", "Close my account", None)
    service.decide(ADMIN, request.id, "completed", "Deleted what the law allows", "key-00010-auto")
    with privacy_uow() as uow:
        entries = uow.audit.for_request(UUID(request.id))
    assert [(e.actor_id, e.action, e.borrower_id) for e in entries] == [
        ("borrower-1", "data_request.received", "borrower-1"),
        ("admin-1", "data_request.completed", "borrower-1"),
    ]
    assert entries[0].detail == {"kind": "deletion"}
    assert entries[1].detail == {"kind": "deletion", "outcome": "completed"}
