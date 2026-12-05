"""Applications are checked against the borrower's limit from the credit context (ADR 0007)."""

from __future__ import annotations

from collections.abc import Callable

import pytest

from lending.origination.application.errors import (
    AmountAboveLimit,
    BorrowingFrozen,
    LimitCurrencyMismatch,
    LimitsUnavailable,
)
from lending.origination.application.ports import BorrowerLimit, UnitOfWork
from lending.origination.application.service import OriginationService
from lending.origination.domain.loan_application import InvalidApplication
from lending.origination.infrastructure.in_memory import (
    FixedBorrowingLimits,
    InMemoryProductCatalog,
)
from lending.shared.application.security import Actor
from lending.shared.domain.money import Money
from tests.support import FixedClock, make_origination_service

from .test_origination_service import decide_cmd, submit_cmd


def limit(amount: str, frozen: bool = False) -> BorrowerLimit:
    return BorrowerLimit(limit=Money.of(amount, "UGX"), frozen=frozen)


@pytest.fixture
def limits() -> FixedBorrowingLimits:
    return FixedBorrowingLimits(limit("400000"))


@pytest.fixture
def limited(
    uow_factory: Callable[[], UnitOfWork],
    clock: FixedClock,
    catalog: InMemoryProductCatalog,
    limits: FixedBorrowingLimits,
) -> OriginationService:
    return make_origination_service(
        uow_factory=uow_factory, catalog=catalog, clock=clock, limits=limits
    )


def count(service: OriginationService, borrower: Actor) -> int:
    return len(service.list_mine(borrower, cursor=None, limit=50).items)


def test_amount_at_the_limit_is_accepted(limited: OriginationService, borrower: Actor) -> None:
    assert limited.submit(borrower, submit_cmd(amount="400000")).status == "submitted"


def test_amount_above_the_limit_is_refused_with_the_limit(
    limited: OriginationService, borrower: Actor
) -> None:
    with pytest.raises(AmountAboveLimit) as raised:
        limited.submit(borrower, submit_cmd(amount="400001"))
    assert raised.value.extra() == {"limit": "400000"}
    assert count(limited, borrower) == 0


def test_frozen_borrower_is_refused_even_within_the_limit(
    limited: OriginationService, limits: FixedBorrowingLimits, borrower: Actor
) -> None:
    limits.by_borrower[borrower.id] = limit("400000", frozen=True)
    with pytest.raises(BorrowingFrozen):
        limited.submit(borrower, submit_cmd(amount="100000"))
    assert count(limited, borrower) == 0


def test_no_policy_in_force_refuses_applications(
    limited: OriginationService, limits: FixedBorrowingLimits, borrower: Actor
) -> None:
    limits.by_borrower[borrower.id] = None
    with pytest.raises(LimitsUnavailable):
        limited.submit(borrower, submit_cmd(amount="100000"))


def test_product_maximum_still_applies_under_a_higher_limit(
    limited: OriginationService, limits: FixedBorrowingLimits, borrower: Actor
) -> None:
    limits.by_borrower[borrower.id] = limit("9000000")
    with pytest.raises(InvalidApplication, match="amount must be between"):
        limited.submit(borrower, submit_cmd(amount="5000001"))


def test_a_replay_returns_the_original_even_after_the_limit_drops(
    limited: OriginationService, limits: FixedBorrowingLimits, borrower: Actor
) -> None:
    first = limited.submit(borrower, submit_cmd(amount="400000"))
    limits.by_borrower[borrower.id] = limit("100000")
    assert limited.submit(borrower, submit_cmd(amount="400000")) == first


# --- Approval checks the limit again (it may have changed since submission) ----------------


def test_approval_is_refused_when_the_borrower_was_frozen_after_applying(
    limited: OriginationService, limits: FixedBorrowingLimits, borrower: Actor, officer: Actor
) -> None:
    app = limited.submit(borrower, submit_cmd(amount="300000"))
    limits.by_borrower[borrower.id] = limit("400000", frozen=True)
    with pytest.raises(BorrowingFrozen, match="frozen"):
        limited.decide(officer, decide_cmd(app.id))
    assert limited.get(officer, app.id).status == "submitted"


def test_approval_is_refused_when_the_limit_dropped_below_the_amount(
    limited: OriginationService, limits: FixedBorrowingLimits, borrower: Actor, officer: Actor
) -> None:
    app = limited.submit(borrower, submit_cmd(amount="300000"))
    limits.by_borrower[borrower.id] = limit("200000")
    with pytest.raises(AmountAboveLimit) as raised:
        limited.decide(officer, decide_cmd(app.id))
    assert raised.value.extra() == {"limit": "200000"}


def test_a_rejection_needs_no_limit(
    limited: OriginationService, limits: FixedBorrowingLimits, borrower: Actor, officer: Actor
) -> None:
    app = limited.submit(borrower, submit_cmd(amount="300000"))
    limits.by_borrower[borrower.id] = limit("400000", frozen=True)
    view = limited.decide(officer, decide_cmd(app.id, outcome="reject"))
    assert view.status == "rejected"


def test_a_limit_in_another_currency_is_an_error_not_a_pass(
    limited: OriginationService, limits: FixedBorrowingLimits, borrower: Actor
) -> None:
    limits.by_borrower[borrower.id] = BorrowerLimit(limit=Money.of("400", "USD"), frozen=False)
    with pytest.raises(LimitCurrencyMismatch) as raised:
        limited.submit(borrower, submit_cmd(amount="100000"))
    assert raised.value.status_code == 409
    assert count(limited, borrower) == 0
