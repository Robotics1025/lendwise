"""CreditService over both stores: policies, limits, ladder events, overrides (ADR 0007)."""

from __future__ import annotations

from datetime import timedelta

import pytest

from lending.credit.application.commands import (
    AdjustLimit,
    DraftPolicy,
    PublishPolicy,
    RevisePolicy,
)
from lending.credit.application.errors import NoLimitPolicy
from lending.credit.application.service import CreditService
from lending.credit.domain.ladder import InvalidLimit, LoanClosed, LoanOutcome
from lending.shared.application.errors import IdempotencyConflict, NotFound, PermissionDenied
from lending.shared.application.security import Actor
from tests.credit_support import terms_input
from tests.support import FixedClock

from .conftest import APPROVER, AUDITOR, BORROWER, CREDIT_MANAGER, OFFICER, PM, PM_AND_APPROVER


def publish_seed(credit: CreditService, version: int = 1, **terms: object) -> None:
    credit.draft_policy(PM, DraftPolicy(f"draft-{version}", terms_input(**terms)))  # type: ignore[arg-type]
    credit.publish_policy(APPROVER, PublishPolicy(f"publish-{version}", version))


def close(credit: CreditService, outcome: str, loan: str, clock: FixedClock, borrower: str = "b-1"):  # type: ignore[no-untyped-def]
    clock.current += timedelta(days=1)
    return credit.record_loan_closed(
        LoanClosed(loan, borrower, LoanOutcome(outcome), clock.current)
    )


# --- Policies ------------------------------------------------------------------------------


def test_draft_then_publish_by_another_person(credit: CreditService) -> None:
    draft = credit.draft_policy(PM, DraftPolicy("draft-1", terms_input()))
    assert (draft.version, draft.status, draft.author_id, draft.approver_id) == (
        1,
        "draft",
        "pm-1",
        None,
    )
    assert [lv.limit for lv in draft.levels][:2] == ["100000", "200000"]

    published = credit.publish_policy(APPROVER, PublishPolicy("publish-1", 1))

    assert (published.status, published.approver_id) == ("published", "ap-1")
    assert published.published_at is not None
    assert [v.status for v in credit.list_policies(AUDITOR)] == ["published"]


def test_admin_can_publish_their_own_draft(credit: CreditService) -> None:
    credit.draft_policy(PM_AND_APPROVER, DraftPolicy("draft-1", terms_input()))
    published = credit.publish_policy(PM_AND_APPROVER, PublishPolicy("publish-1", 1))
    assert published.status == "published"
    assert published.author_id == PM_AND_APPROVER.id
    assert published.approver_id == PM_AND_APPROVER.id
    assert [v.status for v in credit.list_policies(PM)] == ["published"]


def test_another_admin_can_revise_a_draft(credit: CreditService) -> None:
    credit.draft_policy(PM, DraftPolicy("draft-1", terms_input()))
    other_pm = Actor("pm-2", PM.roles)
    revised = credit.revise_policy(other_pm, RevisePolicy("rev-1", 1, terms_input(start_level=2)))
    assert revised.start_level == 2
    assert revised.author_id == PM.id
    with pytest.raises(PermissionDenied):
        credit.revise_policy(AUDITOR, RevisePolicy("rev-2", 1, terms_input(start_level=3)))


def test_policy_roles(credit: CreditService) -> None:
    with pytest.raises(PermissionDenied):
        credit.draft_policy(AUDITOR, DraftPolicy("draft-1", terms_input()))
    with pytest.raises(PermissionDenied):
        credit.draft_policy(BORROWER, DraftPolicy("draft-2", terms_input()))
    credit.draft_policy(PM, DraftPolicy("draft-1", terms_input()))
    # Auditors and borrowers can never revise or publish policy drafts.
    for outsider in (AUDITOR, BORROWER):
        with pytest.raises(PermissionDenied):
            credit.revise_policy(outsider, RevisePolicy("rev-1", 1, terms_input(start_level=2)))
        with pytest.raises(PermissionDenied):
            credit.publish_policy(outsider, PublishPolicy("publish-1", 1))
    for reader in (PM, APPROVER, AUDITOR):
        assert len(credit.list_policies(reader)) == 1
    with pytest.raises(PermissionDenied):
        credit.list_policies(BORROWER)


def test_policy_draft_is_idempotent(credit: CreditService) -> None:
    first = credit.draft_policy(PM, DraftPolicy("draft-1", terms_input()))
    assert credit.draft_policy(PM, DraftPolicy("draft-1", terms_input())) == first
    with pytest.raises(IdempotencyConflict):
        credit.draft_policy(PM, DraftPolicy("draft-1", terms_input(start_level=2)))


def test_unknown_policy_version_is_not_found(credit: CreditService) -> None:
    with pytest.raises(NotFound):
        credit.publish_policy(APPROVER, PublishPolicy("publish-9", 9))


# --- Limits --------------------------------------------------------------------------------


def test_no_published_policy_means_no_limit(credit: CreditService) -> None:
    with pytest.raises(NoLimitPolicy):
        credit.my_limit(BORROWER)
    assert credit.limit_facts("b-1") is None


def test_new_borrower_is_at_the_start_level(credit: CreditService) -> None:
    publish_seed(credit)
    view = credit.my_limit(BORROWER)
    assert (view.limit, view.level, view.status, view.source) == ("100000", 1, "active", "policy")
    assert view.next_limit == "200000"
    assert view.how_to_increase == "Repay on time to unlock UGX 200,000"
    assert view.history is None
    assert len(view.levels) == 6
    facts = credit.limit_facts("b-1")
    assert facts is not None and (facts.limit, facts.frozen) == ("100000", False)


def test_ladder_events_promote_hold_demote_and_unfreeze(
    credit: CreditService, clock: FixedClock
) -> None:
    publish_seed(credit)
    assert close(credit, "repaid_on_time", "l-1", clock).limit == "200000"
    assert close(credit, "repaid_late", "l-2", clock).limit == "200000"
    assert close(credit, "repaid_on_time", "l-3", clock).limit == "400000"

    frozen = close(credit, "defaulted", "l-4", clock)
    assert (frozen.limit, frozen.status, frozen.next_limit) == ("100000", "frozen", None)
    assert frozen.how_to_increase == "Repay your overdue loan in full to borrow again."
    assert credit.limit_facts("b-1").frozen  # type: ignore[union-attr]

    active = close(credit, "repaid_after_default", "l-4", clock)
    assert (active.limit, active.status) == ("100000", "active")

    history = credit.borrower_limit(OFFICER, "b-1").history
    assert history is not None
    assert [h.cause for h in history] == [
        "hold",
        "demotion",
        "promotion",
        "hold",
        "promotion",
        "policy_start",
    ]


def test_a_redelivered_loan_closed_fact_promotes_once(
    credit: CreditService, clock: FixedClock
) -> None:
    publish_seed(credit)
    fact = LoanClosed("l-1", "b-1", LoanOutcome.REPAID_ON_TIME, clock.current)
    credit.record_loan_closed(fact)
    assert credit.record_loan_closed(fact).limit == "200000"
    assert credit.my_limit(BORROWER).limit == "200000"


def test_manual_adjustment_is_audited_and_idempotent(credit: CreditService) -> None:
    publish_seed(credit)
    command = AdjustLimit("adj-1", "b-1", "750000", "Verified payslips for 12 months")

    view = credit.adjust_limit(CREDIT_MANAGER, command)

    assert (view.limit, view.source, view.level, view.next_limit) == (
        "750000",
        "manual",
        None,
        None,
    )
    assert credit.adjust_limit(CREDIT_MANAGER, command) == view
    staff = credit.borrower_limit(AUDITOR, "b-1")
    assert staff.history is not None
    latest = staff.history[0]
    assert (latest.cause, latest.actor_id, latest.reason) == (
        "manual",
        "cm-1",
        "Verified payslips for 12 months",
    )
    assert (latest.from_limit, latest.to_limit) == ("100000", "750000")
    assert len(staff.history) == 2  # policy_start + manual: the replay added nothing
    with pytest.raises(IdempotencyConflict):
        credit.adjust_limit(CREDIT_MANAGER, AdjustLimit("adj-1", "b-1", "1", "Other reason"))


@pytest.mark.parametrize(
    ("limit", "reason"), [("2000001", "Above the ceiling"), ("12.5", "Not whole UGX"), ("1", "x")]
)
def test_manual_adjustment_bounds(credit: CreditService, limit: str, reason: str) -> None:
    publish_seed(credit)
    with pytest.raises(InvalidLimit):
        credit.adjust_limit(CREDIT_MANAGER, AdjustLimit("adj-1", "b-1", limit, reason))


def test_only_admins_adjust_and_only_staff_read_others(credit: CreditService) -> None:
    publish_seed(credit)
    command = AdjustLimit("adj-1", "b-1", "500000", "Good history")
    for outsider in (AUDITOR, BORROWER):
        with pytest.raises(PermissionDenied):
            credit.adjust_limit(outsider, command)
    for outsider in (BORROWER,):
        with pytest.raises(PermissionDenied):
            credit.borrower_limit(outsider, "b-1")
    with pytest.raises(PermissionDenied):
        credit.my_limit(OFFICER)


def test_unknown_borrower_is_not_found(credit: CreditService) -> None:
    publish_seed(credit)
    with pytest.raises(NotFound):
        credit.borrower_limit(OFFICER, "nobody")
    with pytest.raises(NotFound):
        credit.adjust_limit(CREDIT_MANAGER, AdjustLimit("adj-1", "nobody", "1", "Reason!"))


def test_new_policy_keeps_level_indexes_and_records_the_change(
    credit: CreditService, clock: FixedClock
) -> None:
    publish_seed(credit)
    close(credit, "repaid_on_time", "l-1", clock)
    close(credit, "repaid_on_time", "l-2", clock, borrower="b-2")
    close(credit, "repaid_on_time", "l-3", clock, borrower="b-2")
    credit.adjust_limit(CREDIT_MANAGER, AdjustLimit("adj-1", "b-3", "900000", "Manual review"))

    clock.current += timedelta(days=1)
    publish_seed(credit, version=2, amounts=("150000", "300000", "500000"))

    assert credit.my_limit(BORROWER).limit == "300000"  # level 2 kept
    b2 = credit.borrower_limit(OFFICER, "b-2")
    assert (b2.limit, b2.level) == ("500000", 3)
    assert b2.history is not None and b2.history[0].cause == "policy_change"
    assert (b2.history[0].from_limit, b2.history[0].to_limit) == ("400000", "500000")
    assert b2.history[0].actor_id == "ap-1"
    manual = credit.borrower_limit(OFFICER, "b-3")
    assert manual.limit == "900000" and manual.history is not None
    assert manual.history[0].cause == "manual"
    newcomer = credit.borrower_limit(OFFICER, "b-new")
    assert (newcomer.limit, newcomer.history) == ("150000", ())
    assert [v.status for v in credit.list_policies(PM)] == ["retired", "published"]
