"""The borrower's profile photo over HTTP (ADR 0021), through the development wiring."""

from __future__ import annotations

import io
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from lending.identity.domain.avatar import AVATAR_MAX_BYTES
from lending.main import _compose
from tests.support_kyc import image_bytes

OFFICER = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "loan_officer"}
OPS = {"X-Dev-Actor-Id": "ops-1", "X-Dev-Actor-Roles": "operations"}
AUDITOR = {"X-Dev-Actor-Id": "auditor-1", "X-Dev-Actor-Roles": "auditor"}
CREDIT = {"X-Dev-Actor-Id": "cm-1", "X-Dev-Actor-Roles": "credit_manager"}
PRODUCT = {"X-Dev-Actor-Id": "pm-1", "X-Dev-Actor-Roles": "product_manager"}


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[TestClient]:
    monkeypatch.delenv("LENDING_FAKE_MOBILE_MONEY", raising=False)
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    monkeypatch.setenv("LENDING_ENV", "development")
    app = _compose(
        engine=None,
        dev_headers=True,
        seed_fixtures=True,
        seed_demo=False,
        kyc_default="filesystem",
        fake_sms=True,
        fake_mobile_money=True,
    )
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def borrower(client: TestClient) -> dict[str, str]:
    session = client.post(
        "/v1/auth/phone", json={"id_token": "dev-sms:+256701000009", "pin": "4071"}
    ).json()
    return {"Authorization": f"Bearer {session['token']}"}


def put(client: TestClient, headers: dict[str, str], data: bytes) -> Any:
    return client.put(
        "/v1/me/avatar", files={"file": ("me.png", data, "image/png")}, headers=headers
    )


def test_upload_read_and_delete_my_avatar(client: TestClient, borrower: dict[str, str]) -> None:
    assert client.get("/v1/me", headers=borrower).json()["avatar_version"] is None
    assert client.get("/v1/me/avatar", headers=borrower).status_code == 404

    uploaded = put(client, borrower, image_bytes("PNG", (900, 600), exif=False))
    assert uploaded.status_code == 200, uploaded.text
    body = uploaded.json()
    assert set(body) == {"version", "updated_at", "width", "height"}
    assert (body["version"], body["width"], body["height"]) == (1, 512, 512)
    assert client.get("/v1/me", headers=borrower).json()["avatar_version"] == 1

    image = client.get("/v1/me/avatar", headers=borrower)
    assert image.status_code == 200
    assert image.headers["content-type"] == "image/jpeg"
    assert image.headers["cache-control"] == "private, no-cache"
    assert image.headers["etag"] == '"v1"'
    assert image.headers["x-content-type-options"] == "nosniff"
    assert Image.open(io.BytesIO(image.content)).size == (512, 512)

    unchanged = client.get("/v1/me/avatar", headers={**borrower, "If-None-Match": '"v1"'})
    assert unchanged.status_code == 304 and unchanged.content == b""

    assert put(client, borrower, image_bytes()).json()["version"] == 2
    assert client.get("/v1/me/avatar", headers=borrower).headers["etag"] == '"v2"'
    stale = client.get("/v1/me/avatar", headers={**borrower, "If-None-Match": '"v1"'})
    assert stale.status_code == 200

    assert client.delete("/v1/me/avatar", headers=borrower).status_code == 204
    assert client.get("/v1/me/avatar", headers=borrower).status_code == 404
    assert client.get("/v1/me", headers=borrower).json()["avatar_version"] is None
    assert client.delete("/v1/me/avatar", headers=borrower).status_code == 204


def test_bad_uploads_use_the_id_document_error_codes(
    client: TestClient, borrower: dict[str, str]
) -> None:
    too_large = put(client, borrower, b"\xff\xd8\xff" + b"0" * AVATAR_MAX_BYTES)
    assert (too_large.status_code, too_large.json()["error"]) == (413, "file_too_large")
    pdf = put(client, borrower, b"%PDF-1.7 hello")
    assert (pdf.status_code, pdf.json()["error"]) == (415, "unsupported_image")
    small = put(client, borrower, image_bytes("JPEG", (100, 100)))
    assert (small.status_code, small.json()["error"]) == (422, "image_too_small")
    assert client.put("/v1/me/avatar", headers=borrower).status_code == 422  # no file


def test_avatar_endpoints_need_a_borrower_account(client: TestClient) -> None:
    assert put(client, {}, image_bytes()).status_code == 401
    assert client.get("/v1/me/avatar").status_code == 401
    assert client.delete("/v1/me/avatar").status_code == 401
    staff = put(client, OFFICER, image_bytes())
    assert (staff.status_code, staff.json()["error"]) == (403, "account_required")


def test_staff_read_a_customers_avatar(client: TestClient, borrower: dict[str, str]) -> None:
    me = client.get("/v1/me", headers=borrower).json()["id"]
    path = f"/v1/customers/{me}/avatar"
    assert client.get(path, headers=OFFICER).status_code == 404
    assert client.get(f"/v1/customers/{me}", headers=OFFICER).json()["avatar_version"] is None
    put(client, borrower, image_bytes())

    for headers in (OFFICER, OPS, AUDITOR, CREDIT):
        response = client.get(path, headers=headers)
        assert response.status_code == 200, headers
        assert response.headers["content-type"] == "image/jpeg"
        assert response.headers["cache-control"] == "private, no-cache"
        assert response.headers["etag"] == '"v1"'
        assert response.headers["x-content-type-options"] == "nosniff"
    assert client.get(f"/v1/customers/{me}", headers=OFFICER).json()["avatar_version"] == 1
    cached = client.get(path, headers={**OFFICER, "If-None-Match": '"v1"'})
    assert cached.status_code == 304

    assert client.get(path).status_code == 401
    assert client.get(path, headers=PRODUCT).status_code == 403
    assert client.get(path, headers=borrower).status_code == 403
    assert client.get("/v1/customers/not-an-id/avatar", headers=OFFICER).status_code == 404


def test_staff_views_are_not_audited_but_changes_are(
    client: TestClient, borrower: dict[str, str]
) -> None:
    me = client.get("/v1/me", headers=borrower).json()["id"]
    put(client, borrower, image_bytes())
    client.get(f"/v1/customers/{me}/avatar", headers=OFFICER)
    client.delete("/v1/me/avatar", headers=borrower)
    entries = client.get(f"/v1/audit-log?account_id={me}", headers=AUDITOR).json()["items"]
    actions = [e["action"] for e in entries if e["action"].startswith("account.avatar")]
    assert actions == ["account.avatar_removed", "account.avatar_updated"]
    assert not any("view" in e["action"] for e in entries)
