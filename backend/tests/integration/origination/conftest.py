from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import TYPE_CHECKING

import pytest

from lending.origination.application.ports import UnitOfWork
from lending.origination.application.service import OriginationService
from lending.origination.domain.loan_application import ProductTerms
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
)
from lending.shared.application.security import Actor, Role
from tests.integration.conftest import truncate_all
from tests.support import FixedClock, make_origination_service

if TYPE_CHECKING:
    from sqlalchemy import Engine

    from lending.origination.infrastructure.postgres import PostgresOriginationStore


@pytest.fixture
def pg_store(engine: Engine) -> Iterator[PostgresOriginationStore]:
    from lending.origination.infrastructure.postgres import PostgresOriginationStore

    truncate_all(engine)
    yield PostgresOriginationStore(engine)
    truncate_all(engine)


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.postgres)])
def uow_factory(request: pytest.FixtureRequest) -> Callable[[], UnitOfWork]:
    """Run a test once against the in-memory store and once against PostgreSQL."""
    if request.param == "memory":
        return InMemoryOriginationStore().unit_of_work
    store: PostgresOriginationStore = request.getfixturevalue("pg_store")
    return store.unit_of_work


@pytest.fixture
def store() -> InMemoryOriginationStore:
    return InMemoryOriginationStore()


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock()


@pytest.fixture
def catalog(personal_loan_v1: ProductTerms) -> InMemoryProductCatalog:
    return InMemoryProductCatalog([personal_loan_v1])


@pytest.fixture
def service(
    store: InMemoryOriginationStore, clock: FixedClock, catalog: InMemoryProductCatalog
) -> OriginationService:
    return make_origination_service(uow_factory=store.unit_of_work, catalog=catalog, clock=clock)


@pytest.fixture
def any_service(
    uow_factory: Callable[[], UnitOfWork], clock: FixedClock, catalog: InMemoryProductCatalog
) -> OriginationService:
    """The service over each store in turn (see `uow_factory`)."""
    return make_origination_service(uow_factory=uow_factory, catalog=catalog, clock=clock)


@pytest.fixture
def borrower() -> Actor:
    return Actor("borrower-1", frozenset({Role.BORROWER}))


@pytest.fixture
def other_borrower() -> Actor:
    return Actor("borrower-2", frozenset({Role.BORROWER}))


@pytest.fixture
def officer() -> Actor:
    return Actor("officer-1", frozenset({Role.LOAN_OFFICER}))


@pytest.fixture
def other_officer() -> Actor:
    return Actor("officer-2", frozenset({Role.LOAN_OFFICER}))


@pytest.fixture
def manager() -> Actor:
    return Actor("manager-1", frozenset({Role.CREDIT_MANAGER}))


@pytest.fixture
def auditor() -> Actor:
    return Actor("auditor-1", frozenset({Role.AUDITOR}))
