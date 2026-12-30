"""The credit schema matches the adapter, and the database backs up the domain."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest

pytest.importorskip("testcontainers.postgres")

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Engine, insert
from sqlalchemy.exc import IntegrityError

from lending.credit.infrastructure.postgres import (
    borrower_limit_changes,
    borrower_limits,
    limit_policy_versions,
    metadata,
)
from tests.integration.conftest import truncate_all

pytestmark = pytest.mark.postgres
AT = datetime(2026, 10, 1, tzinfo=UTC)


def test_credit_migration_matches_adapter_table_definitions(engine: Engine) -> None:
    with engine.connect() as conn:
        context = MigrationContext.configure(
            conn,
            opts={
                "include_schemas": True,
                "include_name": lambda name, type_, _: type_ != "schema" or name == "credit",
            },
        )
        assert compare_metadata(context, metadata) == []


def _version(**overrides: object) -> dict[str, object]:
    row: dict[str, object] = {
        "number": 1,
        "levels": [{"level": 1, "limit": "100000"}],
        "start_level": 1,
        "default_after_days": 30,
        "status": "draft",
        "author_id": "pm",
        "approver_id": None,
        "created_at": AT,
        "last_edited_at": AT,
    }
    row.update(overrides)
    return row


@pytest.mark.parametrize(
    "rows",
    [
        [_version(status="published")],  # published without approver
        [_version(), _version(number=2)],  # two drafts
        [
            _version(status="published", approver_id="a", published_at=AT),
            _version(number=2, status="published", approver_id="a", published_at=AT),
        ],
    ],
)
def test_schema_rejects_invalid_policy_rows(engine: Engine, rows: list[dict[str, object]]) -> None:
    truncate_all(engine)
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(insert(limit_policy_versions), rows)


def test_schema_accepts_self_approved_policy_row(engine: Engine) -> None:
    truncate_all(engine)
    with engine.begin() as conn:
        conn.execute(
            insert(limit_policy_versions),
            [_version(status="published", approver_id="pm", published_at=AT)],
        )
    truncate_all(engine)


def test_schema_requires_actor_and_reason_on_manual_changes(engine: Engine) -> None:
    truncate_all(engine)
    with engine.begin() as conn:
        conn.execute(
            insert(borrower_limits).values(
                borrower_id="b", level=1, frozen=False, currency="UGX", updated_at=AT, version=1
            )
        )
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(
            insert(borrower_limit_changes).values(
                borrower_id="b",
                at=AT,
                from_limit=1,
                to_limit=2,
                currency="UGX",
                cause="manual",
            )
        )
    truncate_all(engine)
