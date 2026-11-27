"""Alembic environment for the lending backend.

The URL comes from `sqlalchemy.url` when set programmatically (tests do this), otherwise from
the `DATABASE_URL` environment variable. It is never read from `alembic.ini`, so credentials
stay out of the repository.
"""

from __future__ import annotations

import os

from alembic import context
from sqlalchemy import pool

from lending.credit.infrastructure.postgres import metadata as credit_metadata
from lending.identity.infrastructure.postgres import metadata as identity_metadata
from lending.origination.infrastructure.postgres import create_origination_engine
from lending.origination.infrastructure.postgres import metadata as origination_metadata
from lending.privacy.infrastructure.postgres import metadata as privacy_metadata
from lending.servicing.infrastructure.postgres import metadata as servicing_metadata

config = context.config

# Metadata of every context's persistence adapter; used by `alembic revision --autogenerate`.
target_metadata = [
    origination_metadata,
    identity_metadata,
    credit_metadata,
    servicing_metadata,
    privacy_metadata,
]
# loan_products is retired (ADR 0032): its tables stay for the record and are left alone.
MANAGED_SCHEMAS = {"origination", "identity", "credit", "servicing", "privacy"}


def _database_url() -> str:
    url = config.get_main_option("sqlalchemy.url") or os.environ.get("DATABASE_URL")
    if not url:
        raise RuntimeError("set DATABASE_URL to run migrations")
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url.removeprefix("postgresql://")
    return url


def _include_name(name: str | None, type_: str, parent_names: object) -> bool:
    if type_ == "schema":
        return name in MANAGED_SCHEMAS
    return True


def run_migrations_offline() -> None:
    context.configure(
        url=_database_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        include_schemas=True,
        include_name=_include_name,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    engine = create_origination_engine(_database_url(), poolclass=pool.NullPool)
    with engine.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            include_schemas=True,
            include_name=_include_name,
            transaction_per_migration=True,
        )
        with context.begin_transaction():
            context.run_migrations()
    engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
