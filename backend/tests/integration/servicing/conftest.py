from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import TYPE_CHECKING

import pytest

from lending.servicing.application.ports import UnitOfWork
from lending.servicing.infrastructure.in_memory import InMemoryServicingStore
from tests.integration.conftest import truncate_all

if TYPE_CHECKING:
    from sqlalchemy import Engine


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.postgres)])
def servicing_uow(request: pytest.FixtureRequest) -> Iterator[Callable[[], UnitOfWork]]:
    """Each servicing test runs against the in-memory store and against PostgreSQL."""
    if request.param == "memory":
        yield InMemoryServicingStore().unit_of_work
        return
    from lending.servicing.infrastructure.postgres import PostgresServicingStore

    engine: Engine = request.getfixturevalue("engine")
    truncate_all(engine)
    yield PostgresServicingStore(engine).unit_of_work
    truncate_all(engine)
