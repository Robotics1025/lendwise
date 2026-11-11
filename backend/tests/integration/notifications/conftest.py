from __future__ import annotations

from collections.abc import Iterator
from typing import TYPE_CHECKING

import pytest

from lending.notifications.infrastructure.in_memory import InMemoryNotificationStore
from tests.integration.conftest import truncate_all
from tests.notifications_support import Store

if TYPE_CHECKING:
    from sqlalchemy import Engine


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.postgres)])
def store(request: pytest.FixtureRequest) -> Iterator[Store]:
    """Each notifications test runs against the in-memory store and against PostgreSQL."""
    if request.param == "memory":
        yield InMemoryNotificationStore()
        return
    from lending.notifications.infrastructure.postgres import PostgresNotificationStore

    engine: Engine = request.getfixturevalue("engine")
    truncate_all(engine)
    yield PostgresNotificationStore(engine)
    truncate_all(engine)
