"""The dev app persists to PostgreSQL when DATABASE_URL is set, so data survives a restart."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

pytest.importorskip("testcontainers.postgres")

from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy import Engine

from lending.main import create_dev_app
from tests.support_auth import sign_up_and_in
from tests.support_kyc import decide_identity, submit_identity

from .test_http_api import OFFICER
from .test_http_api import submit as submit_any

# The seeded placeholder policy starts every borrower at UGX 100,000 (ADR 0007).
START_LIMIT = "100000"


def submit(client: TestClient, **kwargs: Any) -> Any:
    # The dev app seeds one product: quick-loan, 7 to 30 days, weekly payments (ADR 0027).
    return submit_any(
        client, amount=START_LIMIT, product_id="quick-loan", term=30, term_unit="day", **kwargs
    )


pytestmark = pytest.mark.postgres


def test_dev_app_uses_postgres_and_survives_restart(
    engine: Engine,
    pg_store: object,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    tmp_path: Path,
) -> None:
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    # A loan needs an SMS-proven number (ADR 0022); the dev app proves it with fake SMS.
    monkeypatch.setenv("LENDING_FAKE_SMS", "1")
    # A fixed key, so images stored before the restart can be read after it.
    monkeypatch.setenv("KYC_ENCRYPTION_KEY", Fernet.generate_key().decode())
    monkeypatch.setenv("DATABASE_URL", engine.url.render_as_string(hide_password=False))
    monkeypatch.delenv("SMTP_PASSWORD", raising=False)
    monkeypatch.delenv("LENDING_SEED_DEMO", raising=False)

    with TestClient(create_dev_app()) as first:
        borrower = sign_up_and_in(first, caplog)
        # Dev headers may not claim the borrower role in the dev app.
        assert submit(first).status_code == 401
        submit_identity(first, borrower)
        created = submit(first, headers=borrower)
        assert created.status_code == 201, created.text
        app_id = created.json()["id"]
        account_id = created.json()["borrower_id"]
        assert decide_identity(first, account_id).status_code == 200
        decided = first.post(
            f"/v1/loan-applications/{app_id}/decision",
            json={"outcome": "approve", "reason_codes": ["A01"], "note": "Income verified"},
            headers={**OFFICER, "Idempotency-Key": "decide-key-0001"},
        )
        assert decided.status_code == 200

    # A fresh app instance, as after a process restart, reads the same data.
    with TestClient(create_dev_app()) as second:
        # The session and account were stored in PostgreSQL too.
        fetched = second.get(f"/v1/loan-applications/{app_id}", headers=borrower)
        assert fetched.status_code == 200
        assert fetched.json()["status"] == "approved"
        assert fetched.json()["offer"] == decided.json()["offer"]
        # Borrower view: staff-only fields are absent, not null.
        assert "actor_id" not in fetched.json()["decision"]
        assert "note" not in fetched.json()["decision"]
        staff = second.get(f"/v1/loan-applications/{app_id}", headers=OFFICER)
        assert staff.json()["decision"]["actor_id"] == "officer-1"

        # Identity and its encrypted images survived the restart too.
        assert second.get("/v1/me", headers=borrower).json()["identity_status"] == "verified"
        image = second.get(f"/v1/identity-reviews/{account_id}/documents/id_front", headers=OFFICER)
        assert (image.status_code, image.content[:3]) == (200, b"\xff\xd8\xff")

        replay = submit(second, headers=borrower)
        assert replay.json() == created.json()
