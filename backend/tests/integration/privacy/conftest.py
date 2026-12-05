from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import TYPE_CHECKING

import pytest

from lending.privacy.application.ports import UnitOfWork
from lending.privacy.infrastructure.in_memory import InMemoryPrivacyStore
from tests.integration.conftest import truncate_all

if TYPE_CHECKING:
    from sqlalchemy import Engine


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.postgres)])
def privacy_uow(request: pytest.FixtureRequest) -> Iterator[Callable[[], UnitOfWork]]:
    """Each privacy test runs against the in-memory store and against PostgreSQL."""
    if request.param == "memory":
        yield InMemoryPrivacyStore().unit_of_work
        return
    from lending.privacy.infrastructure.postgres import PostgresPrivacyStore

    engine: Engine = request.getfixturevalue("engine")
    truncate_all(engine)
    yield PostgresPrivacyStore(engine).unit_of_work
    truncate_all(engine)
