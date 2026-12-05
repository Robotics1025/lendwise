"""Automatic identity review through the full development wiring (ADR 0011)."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.identity.application.registry_verifier import RegistryVerifier
from lending.identity.infrastructure.verifiers import ManualReviewVerifier
from lending.main import _compose, check_production_settings, identity_verifier_from_env
from tests.support_kyc import BACK, DETAILS, ONBOARDING, image_bytes, upload


def app(monkeypatch: pytest.MonkeyPatch, tmp_path: Path, **env: str) -> TestClient:
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    for name in ("KYC_AUTO_REVIEW", "KYC_AUTO_DECISIONS"):
        monkeypatch.delenv(name, raising=False)
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    return TestClient(
        _compose(
            engine=None,
            dev_headers=True,
            seed_fixtures=True,
            seed_demo=False,
            kyc_default="filesystem",
            fake_sms=True,
        )
    )


def submit(client: TestClient, nin: str) -> Any:
    session = client.post(
        "/v1/auth/phone", json={"id_token": "dev-sms:+256772123456", "pin": "2580"}
    ).json()
    me = {"Authorization": f"Bearer {session['token']}"}
    assert client.post("/v1/me/onboarding", json=ONBOARDING, headers=me).status_code == 200
    assert (
        client.put("/v1/me/identity", json={**DETAILS, "nin": nin}, headers=me).status_code == 200
    )
    assert upload(client, me, "id_front", image_bytes()).status_code == 201
    assert upload(client, me, "id_back", image_bytes(color=BACK)).status_code == 201
    response = client.post("/v1/me/identity/submission", headers=me)
    assert response.status_code == 200, response.text
    return response.json()


@pytest.fixture
def client_factory(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[Any]:
    clients: list[TestClient] = []

    def make(**env: str) -> TestClient:
        client = app(monkeypatch, tmp_path, **env)
        clients.append(client)
        return client

    yield make
    for client in clients:
        client.close()


def test_off_by_default_staff_review_everything(client_factory: Any) -> None:
    assert submit(client_factory(), "CF90012345678A")["status"] == "pending"


def test_a_matching_identity_is_verified_at_once(client_factory: Any) -> None:
    assert submit(client_factory(KYC_AUTO_REVIEW="fake"), "CF90012345678A")["status"] == "verified"


def test_a_mismatch_goes_to_staff_unless_rejections_are_allowed(client_factory: Any) -> None:
    assert submit(client_factory(KYC_AUTO_REVIEW="fake"), "CF90012345000A")["status"] == "pending"
    rejected = submit(
        client_factory(KYC_AUTO_REVIEW="fake", KYC_AUTO_DECISIONS="verify_and_reject"),
        "CF90012345000A",
    )
    assert rejected["status"] == "rejected"


def test_an_outage_leaves_it_for_staff(client_factory: Any) -> None:
    assert submit(client_factory(KYC_AUTO_REVIEW="fake"), "CF90012345333A")["status"] == "pending"


def test_iotec_without_keys_falls_back_to_staff(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("KYC_AUTO_REVIEW", "iotec")
    monkeypatch.delenv("IOTEC_VERIFY_CLIENT_ID", raising=False)
    assert isinstance(identity_verifier_from_env(), ManualReviewVerifier)
    monkeypatch.setenv("IOTEC_VERIFY_CLIENT_ID", "c")
    monkeypatch.setenv("IOTEC_VERIFY_API_KEY", "k")
    assert isinstance(identity_verifier_from_env(), RegistryVerifier)


def test_gnugrid_without_keys_falls_back_to_staff(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("KYC_AUTO_REVIEW", "gnugrid")
    for name in ("GNUGRID_BASE_URL", "GNUGRID_CLIENT_ID", "GNUGRID_CLIENT_SECRET"):
        monkeypatch.delenv(name, raising=False)
    assert isinstance(identity_verifier_from_env(), ManualReviewVerifier)
    monkeypatch.setenv("GNUGRID_BASE_URL", "https://crb.example/api")
    monkeypatch.setenv("GNUGRID_CLIENT_ID", "c")
    monkeypatch.setenv("GNUGRID_CLIENT_SECRET", "s")
    assert isinstance(identity_verifier_from_env(), RegistryVerifier)
    monkeypatch.setenv("GNUGRID_BASE_URL", "http://crb.example/api")
    with pytest.raises(RuntimeError, match="https"):
        identity_verifier_from_env()


def test_production_refuses_the_fake_registry(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("KYC_AUTO_REVIEW", "fake")
    with pytest.raises(Exception, match="KYC_AUTO_REVIEW=fake"):
        check_production_settings()
