from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import TYPE_CHECKING

import pytest

from lending.credit.application.ports import UnitOfWork
from lending.credit.application.service import CreditService
from lending.credit.infrastructure.in_memory import AllBorrowers, FixedCeiling, InMemoryCreditStore
from lending.shared.application.security import Actor, Role
from tests.credit_support import ugx
from tests.integration.conftest import truncate_all
from tests.support import FixedClock

if TYPE_CHECKING:
    from sqlalchemy import Engine


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.postgres)])
def credit_uow(request: pytest.FixtureRequest) -> Iterator[Callable[[], UnitOfWork]]:
    """Each credit test runs against the in-memory store and against PostgreSQL."""
    if request.param == "memory":
        yield InMemoryCreditStore().unit_of_work
        return
    from lending.credit.infrastructure.postgres import PostgresCreditStore

    engine: Engine = request.getfixturevalue("engine")
    truncate_all(engine)
    yield PostgresCreditStore(engine).unit_of_work
    truncate_all(engine)


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock()


@pytest.fixture
def borrowers() -> AllBorrowers:
    return AllBorrowers(unknown=frozenset({"nobody"}))


@pytest.fixture
def credit(
    credit_uow: Callable[[], UnitOfWork], clock: FixedClock, borrowers: AllBorrowers
) -> CreditService:
    return CreditService(
        uow_factory=credit_uow,
        clock=clock,
        ceiling=FixedCeiling(ugx(5_000_000)),
        borrowers=borrowers,
    )


def actor(actor_id: str, *roles: Role) -> Actor:
    return Actor(actor_id, frozenset(roles))


PM = actor("pm-1", Role.PRODUCT_MANAGER)
APPROVER = actor("ap-1", Role.PRODUCT_APPROVER)
PM_AND_APPROVER = actor("pm-1", Role.PRODUCT_MANAGER, Role.PRODUCT_APPROVER)
CREDIT_MANAGER = actor("cm-1", Role.CREDIT_MANAGER)
OFFICER = actor("lo-1", Role.LOAN_OFFICER)
AUDITOR = actor("au-1", Role.AUDITOR)
BORROWER = actor("b-1", Role.BORROWER)
