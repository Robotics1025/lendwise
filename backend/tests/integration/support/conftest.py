from __future__ import annotations

from collections.abc import Iterator
from typing import TYPE_CHECKING

import pytest

from lending.support.infrastructure.in_memory import InMemorySupportStore
from tests.integration.conftest import truncate_all

if TYPE_CHECKING:
    from sqlalchemy import Engine

    from lending.support.infrastructure.postgres import PostgresSupportStore


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.postgres)])
def support_store(
    request: pytest.FixtureRequest,
) -> Iterator[InMemorySupportStore | PostgresSupportStore]:
    """Each support test runs against the in-memory store and against PostgreSQL."""
    if request.param == "memory":
        yield InMemorySupportStore()
        return
    from lending.support.infrastructure.postgres import PostgresSupportStore

    engine: Engine = request.getfixturevalue("engine")
    truncate_all(engine)
    yield PostgresSupportStore(engine)
    truncate_all(engine)
