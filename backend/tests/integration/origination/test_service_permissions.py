"""Who may submit, decide and read loan applications."""

from uuid import uuid4

import pytest

from lending.origination.application.service import OriginationService
from lending.shared.application.errors import NotFound, PermissionDenied
from lending.shared.application.security import Actor, Role

from .test_origination_service import decide_cmd, decline_cmd, submit_cmd


def test_officer_cannot_submit_applications(service: OriginationService, officer: Actor) -> None:
    with pytest.raises(PermissionDenied):
        service.submit(officer, submit_cmd(borrower_id=officer.id))


def test_borrower_cannot_submit_for_another_borrower(
    service: OriginationService, other_borrower: Actor
) -> None:
    with pytest.raises(PermissionDenied):
        service.submit(other_borrower, submit_cmd(borrower_id="borrower-1"))


def test_borrower_cannot_decide(
    service: OriginationService, borrower: Actor, other_borrower: Actor
) -> None:
    app = service.submit(borrower, submit_cmd())
    with pytest.raises(PermissionDenied):
        service.decide(other_borrower, decide_cmd(app.id))


def test_officer_who_is_also_the_applicant_cannot_decide(service: OriginationService) -> None:
    dual = Actor("staff-7", frozenset({Role.BORROWER, Role.ADMIN}))
    app = service.submit(dual, submit_cmd(borrower_id="staff-7"))
    with pytest.raises(Exception, match="own application"):
        service.decide(dual, decide_cmd(app.id))


def test_borrower_reads_own_application(service: OriginationService, borrower: Actor) -> None:
    app = service.submit(borrower, submit_cmd())
    assert service.get(borrower, app.id) == app


def test_borrower_cannot_see_another_borrowers_application(
    service: OriginationService, borrower: Actor, other_borrower: Actor
) -> None:
    app = service.submit(borrower, submit_cmd())
    # NotFound rather than PermissionDenied so ids cannot be probed.
    with pytest.raises(NotFound):
        service.get(other_borrower, app.id)


def test_officer_reads_any_application(
    service: OriginationService, borrower: Actor, officer: Actor
) -> None:
    app = service.submit(borrower, submit_cmd())
    assert service.get(officer, app.id) == app


def test_actor_without_roles_is_denied(service: OriginationService) -> None:
    nobody = Actor("anon", frozenset())
    with pytest.raises(PermissionDenied):
        service.submit(nobody, submit_cmd(borrower_id="anon"))
    with pytest.raises(PermissionDenied):
        service.get(nobody, str(uuid4()))


def test_decline_offer_permissions(
    service: OriginationService,
    borrower: Actor,
    other_borrower: Actor,
    officer: Actor,
    auditor: Actor,
) -> None:
    app = service.submit(borrower, submit_cmd())
    service.decide(officer, decide_cmd(app.id))

    with pytest.raises(NotFound):
        service.decline_offer(other_borrower, decline_cmd(app.id))
    with pytest.raises(PermissionDenied):
        service.decline_offer(officer, decline_cmd(app.id))
    with pytest.raises(PermissionDenied):
        service.decline_offer(auditor, decline_cmd(app.id))
    with pytest.raises(PermissionDenied):
        service.decline_offer(Actor("anon", frozenset()), decline_cmd(app.id))
