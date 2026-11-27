"""The production app factory: fail-closed config, health probes, no dev headers, no seeding."""

from __future__ import annotations

import io
from collections.abc import Iterator
from pathlib import Path

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from lending.main import (
    DEMO_BORROWER_ID,
    PRODUCTION_REQUIRED_ENV,
    ConfigurationError,
    MigrationHistory,
    alembic_head,
    check_production_settings,
    cli,
    create_dev_app,
    create_production_app,
    database_readiness,
    kyc_document_store,
    migrate_command,
    migration_history,
)
from tests.integration.conftest import truncate_all

OFFICER = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "loan_officer"}
# Nothing listens on port 1: connecting fails at once, without touching a real database.
UNREACHABLE_DB = "postgresql+psycopg://lending:secret-password@127.0.0.1:1/lending"
OPTIONAL_ENV = (
    "LENDING_ENV",
    "LENDING_SEED_DEMO",
    "KYC_STORAGE",
    "KYC_STORAGE_DIR",
    "INTEREST_CAP_MONTHLY",
    "DATABASE_POOL_SIZE",
    "DATABASE_MAX_OVERFLOW",
    "FIREBASE_PROJECT_ID",
)


@pytest.fixture
def production_env(monkeypatch: pytest.MonkeyPatch) -> pytest.MonkeyPatch:
    """A complete production configuration pointing at an unreachable database."""
    for name in OPTIONAL_ENV:
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("DATABASE_URL", UNREACHABLE_DB)
    monkeypatch.setenv("KYC_ENCRYPTION_KEY", Fernet.generate_key().decode())
    monkeypatch.setenv("BORROWER_PORTAL_URL", "https://portal.example.test")
    monkeypatch.setenv("ADMIN_PORTAL_URL", "https://admin.example.test")
    monkeypatch.setenv("SMTP_USER", "mailer@example.test")
    monkeypatch.setenv("SMTP_PASSWORD", "smtp-test-password")
    return monkeypatch


def test_missing_settings_are_all_named_and_startup_fails(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for name in (*PRODUCTION_REQUIRED_ENV, *OPTIONAL_ENV):
        monkeypatch.delenv(name, raising=False)
    with pytest.raises(ConfigurationError) as error:
        create_production_app()
    message = str(error.value)
    assert message.startswith("refusing to start")
    for name in PRODUCTION_REQUIRED_ENV:
        assert f"{name} is not set" in message


@pytest.mark.parametrize(
    ("name", "value", "problem"),
    [
        ("KYC_ENCRYPTION_KEY", "not-a-fernet-key", "not a valid Fernet key"),
        ("DATABASE_URL", "mysql://db/lending", "DATABASE_URL must be a postgresql://"),
        ("BORROWER_PORTAL_URL", "portal.example.test", "BORROWER_PORTAL_URL must be an absolute"),
        ("ADMIN_PORTAL_URL", "ftp://admin.example.test", "ADMIN_PORTAL_URL must be an absolute"),
        ("KYC_STORAGE", "s3", "KYC_STORAGE must be one of"),
        ("KYC_STORAGE", "filesystem", "KYC_STORAGE=filesystem needs KYC_STORAGE_DIR"),
        ("LENDING_ENV", "development", "LENDING_ENV=development is for create_dev_app only"),
        ("LENDING_FAKE_SMS", "1", "LENDING_FAKE_SMS is for create_dev_app only"),
        (
            "LENDING_FAKE_MOBILE_MONEY",
            "1",
            "LENDING_FAKE_MOBILE_MONEY is for create_dev_app only",
        ),
        ("INTEREST_CAP_MONTHLY", "lots", "INTEREST_CAP_MONTHLY is not a decimal"),
        ("DATABASE_POOL_SIZE", "-3", "DATABASE_POOL_SIZE must be a whole number"),
    ],
)
def test_invalid_settings_fail_closed(
    production_env: pytest.MonkeyPatch, name: str, value: str, problem: str
) -> None:
    production_env.setenv(name, value)
    with pytest.raises(ConfigurationError, match=problem):
        create_production_app()


def test_secret_values_are_never_echoed(production_env: pytest.MonkeyPatch) -> None:
    production_env.setenv("DATABASE_URL", "mysql://user:hunter2-secret@db/lending")
    production_env.setenv("KYC_ENCRYPTION_KEY", "hunter3-not-a-key")
    with pytest.raises(ConfigurationError) as error:
        check_production_settings()
    assert "hunter2" not in str(error.value) and "hunter3" not in str(error.value)


def test_complete_settings_pass(production_env: pytest.MonkeyPatch, tmp_path: Path) -> None:
    check_production_settings()
    production_env.setenv("KYC_STORAGE", "filesystem")
    production_env.setenv("KYC_STORAGE_DIR", str(tmp_path))
    check_production_settings()


def test_healthz_never_touches_the_database_and_readyz_reports_it(
    production_env: pytest.MonkeyPatch,
) -> None:
    with TestClient(create_production_app()) as client:
        assert client.get("/healthz").json() == {"status": "ok"}
        ready = client.get("/readyz")
    assert ready.status_code == 503
    assert ready.json() == {"status": "unavailable", "reason": "database_unavailable"}
    assert "secret-password" not in ready.text


def test_dev_app_without_a_database_is_always_ready(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    for name in ("DATABASE_URL", "LENDING_SEED_DEMO", "KYC_STORAGE"):
        monkeypatch.delenv(name, raising=False)
    with TestClient(create_dev_app()) as client:
        assert client.get("/readyz").json() == {"status": "ready"}
        assert client.get("/healthz").json() == {"status": "ok"}


def test_kyc_storage_postgres_needs_a_database(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("KYC_STORAGE", "postgres")
    monkeypatch.setenv("KYC_ENCRYPTION_KEY", Fernet.generate_key().decode())
    with pytest.raises(RuntimeError, match="KYC_STORAGE=postgres needs DATABASE_URL"):
        kyc_document_store(None)


def test_migrate_needs_a_database_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert cli(["migrate"]) == 2


def test_alembic_head_is_the_newest_migration() -> None:
    assert alembic_head() == "0026"


# --- Against PostgreSQL ---------------------------------------------------------------------


@pytest.fixture
def production_db(production_env: pytest.MonkeyPatch, engine: Engine) -> Iterator[Engine]:
    production_env.setenv("DATABASE_URL", engine.url.render_as_string(hide_password=False))
    truncate_all(engine)
    yield engine
    truncate_all(engine)


@pytest.mark.postgres
def test_migrate_command_is_idempotent_at_head(production_db: Engine) -> None:
    out = io.StringIO()
    assert migrate_command(out) == 0
    assert out.getvalue().strip() == "database migrated to 0026"


@pytest.mark.postgres
def test_production_app_is_ready_without_dev_headers_or_seed_data(production_db: Engine) -> None:
    with TestClient(create_production_app()) as client:
        assert client.get("/readyz").json() == {"status": "ready"}
        # Development headers are not an authenticator in production.
        assert client.get("/v1/identity-reviews", headers=OFFICER).status_code == 401
        # Nothing is seeded: no placeholder levels (products are gone, ADR 0032).
        assert client.get("/v1/loan-products/published").status_code == 404
    with production_db.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM credit.limit_policy_versions")).scalar() == 0
        assert conn.execute(text("SELECT count(*) FROM identity.accounts")).scalar() == 0


@pytest.mark.postgres
def test_readyz_reports_pending_migrations(production_db: Engine) -> None:
    history = migration_history()
    assert history is not None and history.head == "0026" and "0011" in history.older
    assert database_readiness(production_db, history)() is None
    # This code is newer than the database: wait for `migrate`.
    ahead = MigrationHistory(head="9999", older=history.older | {"0024", "0026"})
    assert database_readiness(production_db, ahead)() == "migrations_pending"


@pytest.mark.postgres
def test_readyz_stays_ready_after_an_app_rollback(production_db: Engine) -> None:
    """Older code on a newer (additively migrated) schema: 0008 is unknown to it, so newer."""
    older_code = MigrationHistory(head="0007", older=frozenset({"0001", "0002"}))
    assert database_readiness(production_db, older_code)() is None


@pytest.mark.postgres
def test_demo_seed_stores_encrypted_images_in_postgres(
    production_db: Engine, production_env: pytest.MonkeyPatch
) -> None:
    production_env.setenv("LENDING_SEED_DEMO", "1")
    with TestClient(create_production_app()) as client:
        assert len(client.get("/v1/loan-products/published").json()) >= 1
    with production_db.connect() as conn:
        blobs = [
            bytes(row.ciphertext)
            for row in conn.execute(text("SELECT ciphertext FROM identity.document_blobs"))
        ]
        keys = list(
            conn.execute(
                text("SELECT storage_key FROM identity.identity_documents WHERE account_id = :id"),
                {"id": DEMO_BORROWER_ID},
            ).scalars()
        )
    # ID front, back and the selfie (required in production, ADR 0022).
    assert len(keys) == len(blobs) == 3
    assert all(not blob.startswith(b"\xff\xd8") for blob in blobs)

    # A restart (seeding again is a no-op) still reads the images: they live in the database.
    with TestClient(create_production_app()) as client:
        assert client.get("/readyz").json() == {"status": "ready"}
    documents = kyc_document_store(production_db, default="postgres")
    for key in keys:
        image = documents.get(key)
        assert image is not None and image.startswith(b"\xff\xd8\xff")


def test_fake_sms_works_only_when_the_dev_app_is_told_to(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("FIREBASE_PROJECT_ID", raising=False)
    token = {"id_token": "dev-sms:+256772123456", "pin": "4071"}
    with TestClient(create_dev_app()) as client:
        assert client.post("/v1/auth/phone", json=token).status_code == 503
    monkeypatch.setenv("LENDING_FAKE_SMS", "1")
    with TestClient(create_dev_app()) as client:
        response = client.post("/v1/auth/phone", json=token)
        assert response.status_code == 200, response.text
        assert response.json()["me"]["phone_number"] == "+256772123456"
        forged = client.post("/v1/auth/phone", json={"id_token": "+256772123456", "pin": "4071"})
        assert forged.status_code == 422


def test_production_never_mounts_the_test_card_checkout(
    production_env: pytest.MonkeyPatch,
) -> None:
    """Even when told to use the fake provider, production has no card checkout test page."""
    production_env.setenv("LENDING_MOBILE_MONEY", "fake")
    app = create_production_app()
    assert type(app.state.card_checkout).__name__ == "UnconfiguredCardCheckout"
    with TestClient(app) as client:
        assert client.get("/dev/card-checkout/anything").status_code == 404
        refused = client.post("/dev/card-checkout/anything", data={"outcome": "success"})
        assert refused.status_code == 404
        assert client.get("/v1/payments/card/return?tx_ref=x").status_code == 200
        assert "/dev/card-checkout" not in client.get("/openapi.json").text


def test_public_api_url_must_be_an_absolute_url(production_env: pytest.MonkeyPatch) -> None:
    production_env.setenv("PUBLIC_API_URL", "api.example.test")
    with pytest.raises(ConfigurationError, match="PUBLIC_API_URL must be an absolute"):
        check_production_settings()
