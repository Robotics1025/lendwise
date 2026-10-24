from __future__ import annotations

from collections.abc import Callable, Iterator
from pathlib import Path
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
from tests.support import FixedClock, make_origination_service

if TYPE_CHECKING:
    from sqlalchemy import Engine

    from lending.origination.infrastructure.postgres import PostgresOriginationStore

BACKEND_ROOT = Path(__file__).resolve().parents[3]


def _docker_available() -> bool:
    try:
        import docker

        docker.from_env().ping()
    except Exception:
        return False
    return True


def alembic_config(url: str) -> object:
    from alembic.config import Config

    config = Config(str(BACKEND_ROOT / "alembic.ini"))
    config.set_main_option("sqlalchemy.url", url)
    return config


@pytest.fixture(scope="session")
def engine() -> Iterator[Engine]:
    """A throwaway PostgreSQL 16 migrated to head, shared by every test in the session."""
    pytest.importorskip("testcontainers.postgres")
    if not _docker_available():
        pytest.skip("Docker is not available; PostgreSQL integration tests skipped")
    from alembic import command
    from testcontainers.postgres import PostgresContainer

    from lending.origination.infrastructure.postgres import create_origination_engine

    with PostgresContainer("postgres:16-alpine", driver="psycopg") as container:
        url = container.get_connection_url()
        command.upgrade(alembic_config(url), "head")  # type: ignore[arg-type]
        engine = create_origination_engine(url)
        try:
            yield engine
        finally:
            engine.dispose()


def truncate_origination(engine: Engine) -> None:
    from sqlalchemy import text

    with engine.begin() as conn:
        conn.execute(
            text(
                "TRUNCATE origination.loan_applications, origination.outbox,"
                " origination.idempotency_keys RESTART IDENTITY"
            )
        )


@pytest.fixture
def pg_store(engine: Engine) -> Iterator[PostgresOriginationStore]:
    from lending.origination.infrastructure.postgres import PostgresOriginationStore

    truncate_origination(engine)
    yield PostgresOriginationStore(engine)
    truncate_origination(engine)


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
