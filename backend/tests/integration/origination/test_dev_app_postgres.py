"""The dev app persists to PostgreSQL when DATABASE_URL is set, so data survives a restart."""

from __future__ import annotations

import pytest

pytest.importorskip("testcontainers.postgres")

from fastapi.testclient import TestClient
from sqlalchemy import Engine

from lending.main import create_dev_app
from tests.support_auth import sign_up_and_in

from .test_http_api import OFFICER, submit

pytestmark = pytest.mark.postgres


def test_dev_app_uses_postgres_and_survives_restart(
    engine: Engine,
    pg_store: object,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.setenv("DATABASE_URL", engine.url.render_as_string(hide_password=False))
    monkeypatch.delenv("SMTP_PASSWORD", raising=False)
    monkeypatch.delenv("LENDING_SEED_DEMO", raising=False)

    with TestClient(create_dev_app()) as first:
        borrower = sign_up_and_in(first, caplog)
        # Dev headers may not claim the borrower role in the dev app.
        assert submit(first).status_code == 401
        created = submit(first, headers=borrower)
        assert created.status_code == 201
        app_id = created.json()["id"]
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

        replay = submit(second, headers=borrower)
        assert replay.json() == created.json()
