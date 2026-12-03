"""Texted sign-in codes over HTTP and in Postgres (ADR 0034)."""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine

from lending.identity.application.phone_codes import PhoneCode
from lending.identity.infrastructure.phone_codes import PostgresPhoneCodeStore
from lending.main import ConfigurationError, _compose, phone_codes_from_env
from lending.shared.infrastructure.clock import SystemClock
from tests.integration.conftest import truncate_all

TEST_PHONE = "+256700000888"


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[TestClient]:
    monkeypatch.delenv("LENDING_FAKE_MOBILE_MONEY", raising=False)
    monkeypatch.delenv("AFRICASTALKING_USERNAME", raising=False)
    monkeypatch.delenv("AFRICASTALKING_API_KEY", raising=False)
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.setenv("PHONE_CODE_SECRET", "s" * 40)
    monkeypatch.setenv("PHONE_TEST_CODES", f"{TEST_PHONE}=135790")
    app = _compose(
        engine=None,
        dev_headers=True,
        seed_fixtures=False,
        seed_demo=False,
        kyc_default="filesystem",
        fake_sms=True,
    )
    with TestClient(app) as test_client:
        yield test_client


def test_sign_up_with_a_texted_code(client: TestClient) -> None:
    sent = client.post("/v1/auth/phone/code", json={"phone": "0700000888"})
    assert sent.status_code == 202
    assert sent.json() == {"phone": TEST_PHONE, "expires_in": 300, "resend_after": 30}

    wrong = client.post(
        "/v1/auth/phone/code/verify", json={"phone": "0700000888", "code": "000000"}
    )
    assert wrong.status_code == 422
    assert wrong.json()["error"] == "invalid_or_expired_code"

    ok = client.post("/v1/auth/phone/code/verify", json={"phone": "0700000888", "code": "135790"})
    assert ok.status_code == 200
    token = ok.json()["id_token"]

    status = client.post("/v1/auth/phone/status", json={"id_token": token})
    assert status.json() == {"pin_set": False}
    session = client.post("/v1/auth/phone", json={"id_token": token, "pin": "2580"})
    assert session.status_code == 200, session.text
    assert client.post("/v1/auth/phone/status", json={"id_token": token}).json() == {
        "pin_set": True
    }


def test_resend_too_soon_is_429(client: TestClient) -> None:
    assert client.post("/v1/auth/phone/code", json={"phone": TEST_PHONE}).status_code == 202
    again = client.post("/v1/auth/phone/code", json={"phone": TEST_PHONE})
    assert again.status_code == 429
    assert again.json()["error"] == "too_many_codes"


def test_real_numbers_need_a_provider(client: TestClient) -> None:
    answer = client.post("/v1/auth/phone/code", json={"phone": "0772123456"})
    assert answer.status_code == 503
    assert answer.json()["error"] == "sms_unavailable"


def test_firebase_tokens_still_work_alongside(client: TestClient) -> None:
    # The fake Firebase verifier (development) stays behind the code verifier.
    status = client.post("/v1/auth/phone/status", json={"id_token": "dev-sms:+256772123456"})
    assert status.status_code == 200


def test_config_rules() -> None:
    clock = SystemClock()
    assert phone_codes_from_env(None, clock, development=False, env={}) is None
    with pytest.raises(ConfigurationError):
        phone_codes_from_env(None, clock, development=False, env={"PHONE_CODE_SECRET": "short"})
    with pytest.raises(ConfigurationError):
        phone_codes_from_env(
            None,
            clock,
            development=True,
            env={
                "PHONE_CODE_SECRET": "s" * 40,
                "AFRICASTALKING_USERNAME": "lendwise",
                "AFRICASTALKING_API_KEY": "k",
            },
        )


@pytest.mark.postgres
def test_postgres_store(engine: Engine) -> None:
    truncate_all(engine)
    store = PostgresPhoneCodeStore(engine)
    now = datetime.now(UTC)
    first = PhoneCode(
        uuid4(), TEST_PHONE, "d1", now - timedelta(minutes=2), now + timedelta(minutes=3)
    )
    second = PhoneCode(uuid4(), TEST_PHONE, "d2", now, now + timedelta(minutes=5))
    store.add(first)
    store.add(second)
    assert store.latest(TEST_PHONE) == second
    store.update(replace(second, attempts=2, used=True))
    latest = store.latest(TEST_PHONE)
    assert latest is not None and latest.attempts == 2 and latest.used
    assert store.count_since(now - timedelta(minutes=5), TEST_PHONE) == 2
    assert store.count_since(now - timedelta(minutes=1)) == 1
    assert store.latest("+256772000000") is None
