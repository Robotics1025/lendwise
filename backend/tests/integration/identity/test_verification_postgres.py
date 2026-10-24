"""Migration 0004: the schema matches the adapter, guards its rows, and rolls back cleanly."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, date, datetime
from typing import Any
from uuid import UUID, uuid4

import pytest

pytest.importorskip("testcontainers.postgres")

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Engine, inspect, text
from sqlalchemy.exc import IntegrityError

from lending.identity.infrastructure.postgres import (
    accounts,
    identity_documents,
    identity_verifications,
    metadata,
)
from tests.integration.conftest import alembic_config, truncate_all

pytestmark = pytest.mark.postgres
AT = datetime(2026, 10, 1, 9, 0, tzinfo=UTC)
KYC_TABLES = {"identity_verifications", "identity_documents", "audit_log", "idempotency_keys"}


@pytest.fixture
def account_id(engine: Engine) -> Iterator[UUID]:
    truncate_all(engine)
    key = uuid4()
    with engine.begin() as conn:
        conn.execute(
            accounts.insert().values(
                id=key,
                email="amina@example.com",
                email_verified=True,
                roles=["borrower"],
                created_at=AT,
                version=1,
            )
        )
    yield key
    truncate_all(engine)


def test_schema_matches_adapter_tables(engine: Engine) -> None:
    with engine.connect() as conn:
        context = MigrationContext.configure(
            conn,
            opts={
                "include_schemas": True,
                "include_name": lambda name, type_, _: type_ != "schema" or name == "identity",
            },
        )
        assert compare_metadata(context, metadata) == []


def _row(account_id: UUID, **overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "account_id": account_id,
        "status": "pending",
        "nin": "CF90012345678A",
        "card_number": "012345678",
        "date_of_birth": date(1990, 5, 17),
        "submitted_at": AT,
        "version": 1,
    }
    row.update(overrides)
    return row


def test_valid_row_is_accepted(engine: Engine, account_id: UUID) -> None:
    with engine.begin() as conn:
        conn.execute(identity_verifications.insert().values(**_row(account_id)))


@pytest.mark.parametrize(
    "overrides",
    [
        {"status": "approved"},
        {"nin": "cm90012345678a"},
        {"card_number": "12345"},
        {"nin": None},  # details are stored all together or not at all
        {"version": 0},
        {"submitted_at": None},  # pending without a submission
        {"status": "verified"},  # verified without a review
        {
            "status": "verified",
            "review_outcome": "reject",
            "review_reason_code": "ID_UNREADABLE",
            "review_note": "",
            "reviewed_by": "officer-1",
            "reviewed_at": AT,
        },
        {"status": "rejected", "review_outcome": "reject"},  # partial review record
    ],
)
def test_schema_rejects_invalid_rows(
    engine: Engine, account_id: UUID, overrides: dict[str, Any]
) -> None:
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(identity_verifications.insert().values(**_row(account_id, **overrides)))


def test_unknown_document_kind_is_rejected(engine: Engine, account_id: UUID) -> None:
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(
            identity_documents.insert().values(
                account_id=account_id,
                kind="passport",
                storage_key=f"{account_id}/{uuid4()}",
                uploaded_at=AT,
                size_bytes=10,
                width=800,
                height=600,
                sha256="0" * 64,
            )
        )


def test_0004_downgrades_and_upgrades(engine: Engine, account_id: UUID) -> None:
    from alembic import command

    config = alembic_config(engine.url.render_as_string(hide_password=False))
    command.downgrade(config, "0003")  # type: ignore[arg-type]
    try:
        tables = set(inspect(engine).get_table_names(schema="identity"))
        assert not tables & KYC_TABLES
        # Accounts written before 0004 survive the round trip.
        with engine.connect() as conn:
            count = conn.execute(text("SELECT count(*) FROM identity.accounts")).scalar_one()
        assert count == 1
    finally:
        command.upgrade(config, "head")  # type: ignore[arg-type]
    assert set(inspect(engine).get_table_names(schema="identity")) >= KYC_TABLES
