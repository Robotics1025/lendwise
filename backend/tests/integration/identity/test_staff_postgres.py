"""Migration 0005: staff columns match the adapter, guard their rows, and roll back cleanly."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest

pytest.importorskip("testcontainers.postgres")

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Engine, inspect, text
from sqlalchemy.exc import IntegrityError

from lending.identity.infrastructure.postgres import accounts, metadata, verification_tokens
from tests.integration.conftest import alembic_config, truncate_all

pytestmark = pytest.mark.postgres
AT = datetime(2026, 10, 28, 9, 0, tzinfo=UTC)
STAFF_COLUMNS = {"active", "invited_at", "activated_at", "last_sign_in_at"}


@pytest.fixture
def account_id(engine: Engine) -> Iterator[UUID]:
    truncate_all(engine)
    key = uuid4()
    with engine.begin() as conn:
        conn.execute(
            accounts.insert().values(
                id=key,
                email="amina@example.com",
                email_verified=False,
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


def test_existing_rows_default_to_active_and_verify_email(engine: Engine, account_id: UUID) -> None:
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO identity.email_verification_tokens"
                " (token_hash, account_id, created_at, expires_at)"
                " VALUES (:h, :a, :at, :exp)"
            ),
            {"h": "a" * 64, "a": account_id, "at": AT, "exp": AT + timedelta(hours=24)},
        )
        active = conn.execute(
            text("SELECT active FROM identity.accounts WHERE id = :a"), {"a": account_id}
        ).scalar_one()
        purpose = conn.execute(
            text("SELECT purpose FROM identity.email_verification_tokens")
        ).scalar_one()
    assert active is True
    assert purpose == "verify_email"


def test_schema_rejects_borrower_with_staff_roles(engine: Engine, account_id: UUID) -> None:
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(
            accounts.update().where(accounts.c.id == account_id).values(roles=["borrower", "admin"])
        )


def test_schema_rejects_unknown_token_purpose(engine: Engine, account_id: UUID) -> None:
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(
            verification_tokens.insert().values(
                token_hash="b" * 64,
                account_id=account_id,
                created_at=AT,
                expires_at=AT,
                purpose="reset_mfa",
            )
        )


def test_0005_downgrades_and_upgrades(engine: Engine, account_id: UUID) -> None:
    from alembic import command

    with engine.begin() as conn:
        conn.execute(
            verification_tokens.insert().values(
                token_hash="c" * 64,
                account_id=account_id,
                created_at=AT,
                expires_at=AT + timedelta(hours=72),
                purpose="set_password",
            )
        )
    config = alembic_config(engine.url.render_as_string(hide_password=False))
    command.downgrade(config, "0004")  # type: ignore[arg-type]
    try:
        columns = {c["name"] for c in inspect(engine).get_columns("accounts", schema="identity")}
        assert not columns & STAFF_COLUMNS
        with engine.connect() as conn:
            count = conn.execute(text("SELECT count(*) FROM identity.accounts")).scalar_one()
            # An invite token must not survive as an email verification token.
            tokens = conn.execute(
                text("SELECT count(*) FROM identity.email_verification_tokens")
            ).scalar_one()
        assert (count, tokens) == (1, 0)
    finally:
        command.upgrade(config, "head")  # type: ignore[arg-type]
    columns = {c["name"] for c in inspect(engine).get_columns("accounts", schema="identity")}
    assert columns >= STAFF_COLUMNS
