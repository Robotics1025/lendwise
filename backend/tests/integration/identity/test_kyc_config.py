"""KYC configuration at startup (contract "Identity verification", backend config)."""

from __future__ import annotations

from pathlib import Path

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from lending.main import DEMO_BORROWER_ID, create_dev_app, kyc_encryption_key, kyc_settings
from tests.support_kyc import OFFICER


def test_key_from_the_environment_is_used(monkeypatch: pytest.MonkeyPatch) -> None:
    key = Fernet.generate_key().decode()
    monkeypatch.setenv("KYC_ENCRYPTION_KEY", key)
    monkeypatch.setenv("LENDING_ENV", "production")
    assert kyc_encryption_key() == key


def test_invalid_key_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("KYC_ENCRYPTION_KEY", "not-a-fernet-key")
    with pytest.raises(RuntimeError, match="not a valid Fernet key"):
        kyc_encryption_key()


@pytest.mark.parametrize("env", [None, "production", "staging"])
def test_missing_key_fails_outside_development(
    monkeypatch: pytest.MonkeyPatch, env: str | None
) -> None:
    monkeypatch.delenv("KYC_ENCRYPTION_KEY", raising=False)
    if env is None:
        monkeypatch.delenv("LENDING_ENV", raising=False)
    else:
        monkeypatch.setenv("LENDING_ENV", env)
    with pytest.raises(RuntimeError, match="KYC_ENCRYPTION_KEY must be set"):
        kyc_encryption_key()


def test_missing_key_in_development_is_ephemeral_with_a_warning(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.delenv("KYC_ENCRYPTION_KEY", raising=False)
    monkeypatch.setenv("LENDING_ENV", "development")
    with caplog.at_level("WARNING", logger="lending.main"):
        first, second = kyc_encryption_key(), kyc_encryption_key()
    assert first != second
    Fernet(first)
    assert "ephemeral" in caplog.text
    assert first not in caplog.text  # the key itself is never logged


@pytest.mark.parametrize(("raw", "expected"), [(None, False), ("false", False), ("TRUE", True)])
def test_selfie_requirement(
    monkeypatch: pytest.MonkeyPatch, raw: str | None, expected: bool
) -> None:
    if raw is None:
        monkeypatch.delenv("KYC_REQUIRE_SELFIE", raising=False)
    else:
        monkeypatch.setenv("KYC_REQUIRE_SELFIE", raw)
    assert kyc_settings().require_selfie is expected


@pytest.mark.parametrize(("raw", "expected"), [(None, True), ("false", False), ("true", True)])
def test_production_requires_a_selfie_unless_switched_off(
    monkeypatch: pytest.MonkeyPatch, raw: str | None, expected: bool
) -> None:
    """ADR 0022: the production app passes `selfie_by_default=True`."""
    if raw is None:
        monkeypatch.delenv("KYC_REQUIRE_SELFIE", raising=False)
    else:
        monkeypatch.setenv("KYC_REQUIRE_SELFIE", raw)
    assert kyc_settings(selfie_by_default=True).require_selfie is expected


def test_demo_seed_borrower_is_verified_and_images_are_encrypted_on_disk(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.setenv("LENDING_SEED_DEMO", "1")
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("KYC_ENCRYPTION_KEY", raising=False)

    with TestClient(create_dev_app()) as client:
        review = client.get(f"/v1/identity-reviews/{DEMO_BORROWER_ID}", headers=OFFICER)
        image = client.get(
            f"/v1/identity-reviews/{DEMO_BORROWER_ID}/documents/id_front", headers=OFFICER
        )

    assert (review.json()["status"], review.json()["reason_code"]) == ("verified", "ID_OK")
    assert image.content.startswith(b"\xff\xd8\xff")
    files = [p for p in tmp_path.rglob("*") if p.is_file()]
    assert len(files) == 3  # ID front, ID back and selfie, each a different image
    assert all(not f.read_bytes().startswith(b"\xff\xd8") for f in files)
