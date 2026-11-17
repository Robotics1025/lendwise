"""An application can be assigned only to an active loan officer or credit manager."""

from __future__ import annotations

import pytest

from lending.origination.application.commands import AssignApplication
from lending.origination.application.errors import (
    AssigneeCannotReview,
    AssigneeInactive,
    AssigneeNotFound,
)
from lending.origination.application.ports import StaffMember
from lending.origination.application.service import OriginationService
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
)
from lending.shared.application.security import Actor
from tests.support import FixedClock, StubStaff, make_origination_service

from .test_origination_service import submit_cmd


@pytest.fixture
def staff() -> StubStaff:
    return StubStaff()


@pytest.fixture
def svc(
    store: InMemoryOriginationStore,
    clock: FixedClock,
    catalog: InMemoryProductCatalog,
    staff: StubStaff,
) -> OriginationService:
    return make_origination_service(
        uow_factory=store.unit_of_work, catalog=catalog, clock=clock, staff=staff
    )


def assign(svc: OriginationService, actor: Actor, app_id: str, assignee: str) -> str | None:
    view = svc.assign(
        actor,
        AssignApplication(
            idempotency_key=f"as-{assignee}", application_id=app_id, assignee_id=assignee
        ),
    )
    return view.assignee_id


def test_a_manager_assigns_an_active_officer(
    svc: OriginationService, borrower: Actor, manager: Actor
) -> None:
    app = svc.submit(borrower, submit_cmd())
    assert assign(svc, manager, app.id, "officer-7") == "officer-7"


def test_an_unknown_assignee_is_refused(
    svc: OriginationService, borrower: Actor, manager: Actor
) -> None:
    app = svc.submit(borrower, submit_cmd())
    with pytest.raises(AssigneeNotFound) as caught:
        assign(svc, manager, app.id, "nobody")
    assert caught.value.status_code == 422
    assert svc.get(manager, app.id).status == "submitted"


def test_staff_without_a_review_role_cannot_be_assigned(
    svc: OriginationService, staff: StubStaff, borrower: Actor, manager: Actor
) -> None:
    staff.members["ops-1"] = StaffMember("ops-1", True, frozenset({"operations"}))
    app = svc.submit(borrower, submit_cmd())
    with pytest.raises(AssigneeCannotReview) as caught:
        assign(svc, manager, app.id, "ops-1")
    assert caught.value.status_code == 422


def test_a_switched_off_officer_cannot_be_assigned(
    svc: OriginationService, staff: StubStaff, borrower: Actor, manager: Actor
) -> None:
    staff.members["officer-3"] = StaffMember("officer-3", False, frozenset({"loan_officer"}))
    app = svc.submit(borrower, submit_cmd())
    with pytest.raises(AssigneeInactive) as caught:
        assign(svc, manager, app.id, "officer-3")
    assert caught.value.status_code == 409


def test_a_credit_manager_can_be_assigned(
    svc: OriginationService, borrower: Actor, manager: Actor
) -> None:
    app = svc.submit(borrower, submit_cmd())
    assert assign(svc, manager, app.id, "manager-2") == "manager-2"
