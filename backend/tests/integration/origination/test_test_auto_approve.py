"""LOAN_TEST_AUTO_APPROVE: applications from listed test numbers are approved automatically."""

from __future__ import annotations

import pytest

from lending.origination.application.ports import BorrowerIdentity
from lending.origination.domain.events import LoanApproved
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
)
from lending.shared.application.security import Actor
from tests.integration.origination.test_origination_service import submit_cmd
from tests.support import FixedClock, StubIdentities, make_origination_service

TEST_NUMBER = "+256772123456"  # the stub borrower's mobile money number


def _service(
    store: InMemoryOriginationStore,
    clock: FixedClock,
    catalog: InMemoryProductCatalog,
    numbers: frozenset[str],
    identities: StubIdentities | None = None,
):  # type: ignore[no-untyped-def]
    return make_origination_service(
        uow_factory=store.unit_of_work,
        catalog=catalog,
        clock=clock,
        test_auto_approve=numbers,
        **({"identities": identities} if identities else {}),
    )


def test_an_application_from_a_test_number_is_approved_with_an_offer(
    store: InMemoryOriginationStore,
    clock: FixedClock,
    catalog: InMemoryProductCatalog,
    borrower: Actor,
) -> None:
    service = _service(store, clock, catalog, frozenset({TEST_NUMBER}))

    submitted = service.submit(borrower, submit_cmd())

    view = service.get(borrower, submitted.id)
    assert view.status == "approved"
    assert view.offer is not None
    assert len([e for e in store.outbox if isinstance(e, LoanApproved)]) == 1


def test_other_numbers_stay_with_staff(
    store: InMemoryOriginationStore,
    clock: FixedClock,
    catalog: InMemoryProductCatalog,
    borrower: Actor,
) -> None:
    service = _service(store, clock, catalog, frozenset({"+256700000001"}))

    submitted = service.submit(borrower, submit_cmd())

    assert service.get(borrower, submitted.id).status == "submitted"
    assert service.auto_approve_test_numbers() == 0


def test_without_test_numbers_nothing_is_approved(
    service,
    borrower: Actor,  # type: ignore[no-untyped-def]
) -> None:
    submitted = service.submit(borrower, submit_cmd())

    assert service.auto_approve_test_numbers() == 0
    assert service.get(borrower, submitted.id).status == "submitted"


def test_an_unverified_test_number_is_left_for_staff(
    store: InMemoryOriginationStore,
    clock: FixedClock,
    catalog: InMemoryProductCatalog,
    borrower: Actor,
) -> None:
    identities = StubIdentities(
        BorrowerIdentity("pending", "CM90012345678A", "1990-05-17", "256772123456")
    )
    service = _service(store, clock, catalog, frozenset({TEST_NUMBER}), identities)

    submitted = service.submit(borrower, submit_cmd())

    assert service.get(borrower, submitted.id).status == "submitted"


def test_the_job_approves_applications_already_waiting(
    store: InMemoryOriginationStore,
    clock: FixedClock,
    catalog: InMemoryProductCatalog,
    borrower: Actor,
) -> None:
    waiting = _service(store, clock, catalog, frozenset()).submit(borrower, submit_cmd())
    service = _service(store, clock, catalog, frozenset({TEST_NUMBER}))

    assert service.auto_approve_test_numbers() == 1
    assert service.get(borrower, waiting.id).status == "approved"
    assert service.auto_approve_test_numbers() == 0


@pytest.mark.parametrize("raw", ["0772123456", "+256772123456,abc"])
def test_badly_formed_numbers_are_refused_at_startup(
    raw: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    from lending.main import loan_test_numbers_from_env

    monkeypatch.setenv("LOAN_TEST_AUTO_APPROVE", raw)
    with pytest.raises(RuntimeError):
        loan_test_numbers_from_env()
