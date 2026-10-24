"""Origination checks the borrower's identity (ADR 0006): applying needs a submitted identity,
approving needs a verified one. Runs in memory and on PostgreSQL."""

from __future__ import annotations

from collections.abc import Callable

import pytest

from lending.origination.application.errors import IdentityNotSubmitted, IdentityNotVerified
from lending.origination.application.ports import BorrowerIdentity, UnitOfWork
from lending.origination.application.service import OriginationService
from lending.origination.infrastructure.in_memory import InMemoryProductCatalog
from lending.shared.application.security import Actor
from tests.support import VERIFIED_IDENTITY, FixedClock, StubIdentities, make_origination_service

from .test_origination_service import decide_cmd, submit_cmd


@pytest.fixture
def identities() -> StubIdentities:
    return StubIdentities()


@pytest.fixture
def gated(
    uow_factory: Callable[[], UnitOfWork],
    clock: FixedClock,
    catalog: InMemoryProductCatalog,
    identities: StubIdentities,
) -> OriginationService:
    return make_origination_service(
        uow_factory=uow_factory, catalog=catalog, clock=clock, identities=identities
    )


@pytest.mark.parametrize("status", ["not_started", "in_progress", "rejected"])
def test_applying_needs_a_submitted_identity(
    gated: OriginationService, identities: StubIdentities, borrower: Actor, status: str
) -> None:
    identities.set_status(borrower.id, status)
    with pytest.raises(IdentityNotSubmitted) as error:
        gated.submit(borrower, submit_cmd())
    assert (error.value.status_code, error.value.error_code) == (403, "identity_not_submitted")
    assert gated.list_mine(borrower, cursor=None, limit=20).items == ()


def test_borrower_without_account_cannot_apply(
    gated: OriginationService, identities: StubIdentities, borrower: Actor
) -> None:
    identities.by_borrower[borrower.id] = None
    with pytest.raises(IdentityNotSubmitted):
        gated.submit(borrower, submit_cmd())


def test_borrower_without_mobile_money_number_cannot_apply(
    gated: OriginationService, identities: StubIdentities, borrower: Actor
) -> None:
    identities.by_borrower[borrower.id] = BorrowerIdentity(
        "pending", VERIFIED_IDENTITY.nin, VERIFIED_IDENTITY.date_of_birth, None
    )
    with pytest.raises(IdentityNotSubmitted):
        gated.submit(borrower, submit_cmd())


def test_pending_identity_may_apply_with_details_copied_from_the_account(
    gated: OriginationService, identities: StubIdentities, borrower: Actor
) -> None:
    identities.by_borrower[borrower.id] = BorrowerIdentity(
        "pending", "CF00000000000B", "1985-01-02", "256701234567"
    )
    view = gated.submit(borrower, submit_cmd())
    assert view.applicant is not None
    assert (
        view.applicant.nin,
        view.applicant.date_of_birth,
        view.applicant.mobile_money_number,
    ) == (
        "CF00000000000B",
        "1985-01-02",
        "256701234567",
    )


@pytest.mark.parametrize("status", ["pending", "rejected", "in_progress"])
def test_approval_is_blocked_until_the_identity_is_verified(
    gated: OriginationService,
    identities: StubIdentities,
    borrower: Actor,
    officer: Actor,
    status: str,
) -> None:
    identities.set_status(borrower.id, "pending")
    submitted = gated.submit(borrower, submit_cmd())
    identities.set_status(borrower.id, status)

    with pytest.raises(IdentityNotVerified) as error:
        gated.decide(officer, decide_cmd(submitted.id))
    assert (error.value.status_code, error.value.error_code) == (409, "identity_not_verified")
    assert gated.get(officer, submitted.id).status == "submitted"

    identities.set_status(borrower.id, "verified")
    assert gated.decide(officer, decide_cmd(submitted.id, key="d-2")).status == "approved"


def test_rejection_does_not_need_a_verified_identity(
    gated: OriginationService, identities: StubIdentities, borrower: Actor, officer: Actor
) -> None:
    identities.set_status(borrower.id, "pending")
    submitted = gated.submit(borrower, submit_cmd())
    decided = gated.decide(officer, decide_cmd(submitted.id, outcome="reject"))
    assert decided.status == "rejected"
