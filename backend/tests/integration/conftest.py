"""PostgreSQL fixtures shared by every integration test package (one container per session)."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import TYPE_CHECKING

import pytest

if TYPE_CHECKING:
    from sqlalchemy import Engine

BACKEND_ROOT = Path(__file__).resolve().parents[2]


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


def truncate_all(engine: Engine) -> None:
    from sqlalchemy import text

    with engine.begin() as conn:
        conn.execute(
            text(
                "TRUNCATE origination.credit_checks, origination.loan_applications,"
                " origination.outbox,"
                " origination.idempotency_keys, identity.email_log, identity.sessions,"
                " identity.email_verification_tokens, identity.identity_documents,"
                " identity.identity_verifications, identity.audit_log,"
                " identity.idempotency_keys, identity.payment_methods, identity.account_avatars,"
                " identity.accounts,"
                " identity.document_blobs,"
                " servicing.follow_ups,"
                " servicing.loans, servicing.journal_entries, servicing.idempotency_keys,"
                " servicing.outbox, identity.outbox, notifications.notifications,"
                " notifications.device_tokens, notifications.preferences,"
                " notifications.deliveries, notifications.relay_cursors,"
                " servicing.outbox, privacy.data_requests, privacy.audit_log,"
                " privacy.idempotency_keys, support.messages, support.tickets,"
                " support.assistant_conversations,"
                " support.outbox, support.audit_log, support.idempotency_keys,"
                " credit.limit_policies,"
                " credit.limit_policy_versions, credit.borrower_limit_changes,"
                " credit.borrower_limits, credit.outbox, credit.idempotency_keys,"
                " loan_products.product_versions, loan_products.products,"
                " loan_products.outbox, loan_products.idempotency_keys"
                " RESTART IDENTITY"
            )
        )
