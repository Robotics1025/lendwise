"""Task B4 through the application service, against the in-memory store AND PostgreSQL.

Every test here runs twice (see the `uow_factory` fixture in conftest).
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from lending.origination.application.commands import AcceptOffer, AssignApplication
from lending.origination.application.service import OriginationService
from lending.origination.application.views import ApplicationView
from lending.origination.domain.loan_application import InvalidApplication
from lending.shared.application.errors import IdempotencyConflict, NotFound, PermissionDenied
from lending.shared.application.security import Actor, Role
from lending.shared.domain.model import StateConflict
from tests.support import FixedClock

from .test_origination_service import applicant_input, decide_cmd, submit_cmd

# SUBMITTED_AT is Thu 2026-10-01 12:00 in Kampala: Thu 5 h + Fri 9 h + Mon 9 h + Tue 1 h = 24 h.
SLA_DUE = datetime(2026, 10, 6, 6, 0, tzinfo=UTC)  # Tue 09:00 Kampala


def accept_cmd(view: ApplicationView, key: str = "accept-1", **overrides: str) -> AcceptOffer:
    assert view.offer is not None
    fields = {
        "quote_total_repayable": view.offer.quote.total_repayable,
        "confirmation_text": view.offer.confirmation_text_required,
    }
    fields.update(overrides)
    return AcceptOffer(idempotency_key=key, application_id=view.id, **fields)


def approved(
    service: OriginationService, clock: FixedClock, borrower: Actor, officer: Actor
) -> ApplicationView:
    submitted = service.submit(borrower, submit_cmd())
    clock.current += timedelta(hours=2)
    return service.decide(officer, decide_cmd(submitted.id))


def test_submit_stores_profile_and_sla_deadline(
    any_service: OriginationService, borrower: Actor, officer: Actor
) -> None:
    view = any_service.submit(borrower, submit_cmd())

    assert view.sla_due_at == SLA_DUE.isoformat()
    assert view.applicant is not None
    assert view.applicant.nin == "CM90012345678A"
    assert view.applicant.monthly_income == "1500000"
    assert any_service.get(officer, view.id).applicant == view.applicant


def test_submit_rejects_a_bad_profile_field_by_name(
    any_service: OriginationService, borrower: Actor
) -> None:
    with pytest.raises(InvalidApplication, match="mobile_money_number"):
        any_service.submit(
            borrower, submit_cmd(applicant=applicant_input(mobile_money_number="0772123456"))
        )


def test_assignment_moves_to_in_review(
    any_service: OriginationService, borrower: Actor, officer: Actor
) -> None:
    submitted = any_service.submit(borrower, submit_cmd())

    view = any_service.assign(
        officer,
        AssignApplication(
            idempotency_key="assign-1", application_id=submitted.id, assignee_id="officer-1"
        ),
    )

    assert (view.status, view.assignee_id) == ("in_review", "officer-1")
    assert any_service.get(officer, submitted.id).status == "in_review"


def test_approve_stores_offer_snapshot_priced_at_decision_time(
    any_service: OriginationService, clock: FixedClock, borrower: Actor, officer: Actor
) -> None:
    view = approved(any_service, clock, borrower, officer)

    assert view.status == "approved"
    assert view.offer is not None
    assert view.offer.quote.total_repayable == "1089300"
    assert view.offer.quote.quoted_at == clock.current.isoformat()
    assert view.offer.issued_at == clock.current.isoformat()
    assert view.offer.expires_at == (clock.current + timedelta(days=7)).isoformat()
    assert view.offer.accepted_at is None
    assert view.offer.confirmation_text_required == (
        "I understand I will repay UGX 1,089,300 by 01 Apr 2027"
    )
    # The stored snapshot is what every later read returns.
    assert any_service.get(officer, view.id).offer == view.offer


def test_acceptance_moves_to_offer_accepted_and_replays(
    any_service: OriginationService, clock: FixedClock, borrower: Actor, officer: Actor
) -> None:
    offer = approved(any_service, clock, borrower, officer)
    clock.current += timedelta(days=1)

    first = any_service.accept_offer(borrower, accept_cmd(offer))
    clock.current += timedelta(hours=1)
    second = any_service.accept_offer(borrower, accept_cmd(offer))

    assert first == second
    assert first.status == "offer_accepted"
    assert (
        first.offer is not None
        and first.offer.accepted_at == (clock.current - timedelta(hours=1)).isoformat()
    )
    assert any_service.get(borrower, offer.id) == first


def test_acceptance_key_reuse_with_other_text_conflicts(
    any_service: OriginationService, clock: FixedClock, borrower: Actor, officer: Actor
) -> None:
    offer = approved(any_service, clock, borrower, officer)
    any_service.accept_offer(borrower, accept_cmd(offer))
    with pytest.raises(IdempotencyConflict):
        any_service.accept_offer(borrower, accept_cmd(offer, confirmation_text="other"))


def test_acceptance_with_stale_total_or_after_expiry_conflicts(
    any_service: OriginationService, clock: FixedClock, borrower: Actor, officer: Actor
) -> None:
    offer = approved(any_service, clock, borrower, officer)

    with pytest.raises(StateConflict, match="total"):
        any_service.accept_offer(borrower, accept_cmd(offer, quote_total_repayable="1089000"))
    clock.current += timedelta(days=7)
    with pytest.raises(StateConflict, match="expired"):
        any_service.accept_offer(borrower, accept_cmd(offer, key="accept-2"))
    assert any_service.get(borrower, offer.id).status == "approved"


def test_acceptance_by_another_borrower_is_not_found(
    any_service: OriginationService,
    clock: FixedClock,
    borrower: Actor,
    other_borrower: Actor,
    officer: Actor,
) -> None:
    offer = approved(any_service, clock, borrower, officer)
    with pytest.raises(NotFound):
        any_service.accept_offer(other_borrower, accept_cmd(offer))


def test_borrower_view_omits_staff_fields_and_staff_view_includes_them(
    any_service: OriginationService, clock: FixedClock, borrower: Actor, officer: Actor
) -> None:
    offer = approved(any_service, clock, borrower, officer)

    borrower_view = any_service.get(borrower, offer.id).to_dict()
    staff_view = any_service.get(officer, offer.id).to_dict()

    assert "actor_id" not in borrower_view["decision"]
    assert "note" not in borrower_view["decision"]
    assert borrower_view["decision"]["reason_codes"] == ["A01"]
    assert staff_view["decision"]["actor_id"] == "officer-1"
    assert staff_view["decision"]["note"] == "Income verified"


def test_staff_member_reading_their_own_application_gets_the_borrower_view(
    any_service: OriginationService, clock: FixedClock, officer: Actor
) -> None:
    dual = Actor("staff-7", frozenset({Role.BORROWER, Role.LOAN_OFFICER}))
    submitted = any_service.submit(dual, submit_cmd(borrower_id="staff-7"))
    any_service.decide(officer, decide_cmd(submitted.id))

    decision = any_service.get(dual, submitted.id).to_dict()["decision"]

    assert "actor_id" not in decision and "note" not in decision


def test_self_decision_is_still_rejected(any_service: OriginationService) -> None:
    dual = Actor("staff-7", frozenset({Role.BORROWER, Role.LOAN_OFFICER}))
    submitted = any_service.submit(dual, submit_cmd(borrower_id="staff-7"))
    with pytest.raises(Exception, match="own application"):
        any_service.decide(dual, decide_cmd(submitted.id))


@pytest.mark.parametrize(
    ("outcome", "codes"),
    [("approve", ("R01",)), ("reject", ("A01",)), ("reject", ("R99",)), ("reject", ())],
)
def test_decision_rejects_codes_outside_the_catalogue(
    any_service: OriginationService, borrower: Actor, officer: Actor, outcome: str, codes: tuple
) -> None:
    submitted = any_service.submit(borrower, submit_cmd())
    with pytest.raises(InvalidApplication):
        any_service.decide(officer, decide_cmd(submitted.id, outcome=outcome, codes=codes))
    assert any_service.get(officer, submitted.id).status == "submitted"


def test_rejection_has_no_offer(
    any_service: OriginationService, borrower: Actor, officer: Actor
) -> None:
    submitted = any_service.submit(borrower, submit_cmd())
    view = any_service.decide(officer, decide_cmd(submitted.id, outcome="reject"))
    assert (view.status, view.offer) == ("rejected", None)
    assert view.decision is not None and view.decision.reason_codes == ("R01",)


# --- Assignment permissions ----------------------------------------------------------------


def assign_cmd(application_id: str, assignee: str, key: str = "assign-1") -> AssignApplication:
    return AssignApplication(
        idempotency_key=key, application_id=application_id, assignee_id=assignee
    )


def test_officer_may_only_assign_to_themselves(
    any_service: OriginationService, borrower: Actor, officer: Actor
) -> None:
    submitted = any_service.submit(borrower, submit_cmd())
    with pytest.raises(PermissionDenied):
        any_service.assign(officer, assign_cmd(submitted.id, "officer-2"))


def test_credit_manager_assigns_anyone_and_reassigns(
    any_service: OriginationService, borrower: Actor, officer: Actor, manager: Actor
) -> None:
    submitted = any_service.submit(borrower, submit_cmd())
    any_service.assign(officer, assign_cmd(submitted.id, "officer-1"))

    view = any_service.assign(manager, assign_cmd(submitted.id, "officer-2"))

    assert (view.status, view.assignee_id) == ("in_review", "officer-2")


@pytest.mark.parametrize("roles", [{Role.BORROWER}, {Role.AUDITOR}, {Role.PRODUCT_MANAGER}, set()])
def test_only_officers_and_credit_managers_assign_or_decide(
    any_service: OriginationService, borrower: Actor, roles: set[Role]
) -> None:
    submitted = any_service.submit(borrower, submit_cmd())
    actor = Actor("someone", frozenset(roles))
    with pytest.raises(PermissionDenied):
        any_service.assign(actor, assign_cmd(submitted.id, "someone"))
    with pytest.raises(PermissionDenied):
        any_service.decide(actor, decide_cmd(submitted.id))


def test_auditor_reads_staff_view(
    any_service: OriginationService,
    clock: FixedClock,
    borrower: Actor,
    officer: Actor,
    auditor: Actor,
) -> None:
    offer = approved(any_service, clock, borrower, officer)
    view = any_service.get(auditor, offer.id).to_dict()
    assert view["decision"]["actor_id"] == "officer-1"


def test_staff_cannot_accept_offers(
    any_service: OriginationService, clock: FixedClock, borrower: Actor, officer: Actor
) -> None:
    offer = approved(any_service, clock, borrower, officer)
    with pytest.raises(PermissionDenied):
        any_service.accept_offer(officer, accept_cmd(offer))
