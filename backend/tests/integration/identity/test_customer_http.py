"""Customers and the audit log over HTTP, through the development wiring (demo borrower)."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from lending.main import _compose

OFFICER = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "admin"}
OPS = {"X-Dev-Actor-Id": "ops-1", "X-Dev-Actor-Roles": "admin"}
AUDITOR = {"X-Dev-Actor-Id": "auditor-1", "X-Dev-Actor-Roles": "auditor"}
CREDIT = {"X-Dev-Actor-Id": "cm-1", "X-Dev-Actor-Roles": "admin"}
PRODUCT = {"X-Dev-Actor-Id": "pm-1", "X-Dev-Actor-Roles": "admin"}


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[TestClient]:
    monkeypatch.delenv("LENDING_FAKE_MOBILE_MONEY", raising=False)
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    monkeypatch.setenv("LENDING_ENV", "development")
    app = _compose(
        engine=None,
        dev_headers=True,
        seed_fixtures=True,
        seed_demo=True,
        kyc_default="filesystem",
        fake_sms=True,
        fake_mobile_money=True,
    )
    with TestClient(app) as test_client:
        yield test_client


def borrower_headers(client: TestClient) -> dict[str, str]:
    session = client.post(
        "/v1/auth/phone", json={"id_token": "dev-sms:+256701000009", "pin": "4071"}
    ).json()
    return {"Authorization": f"Bearer {session['token']}"}


def test_staff_search_customers_and_open_the_customer_360(client: TestClient) -> None:
    borrower_headers(client)  # a second borrower signs up by phone
    response = client.get("/v1/customers", headers=AUDITOR)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    page = response.json()
    assert set(page) == {"items", "next_cursor"} and len(page["items"]) == 2
    newest = page["items"][0]
    assert set(newest) == {"id", "full_name", "phone", "identity_status", "created_at"}
    assert newest["phone"] == "*" * 10 + "009"

    found = client.get("/v1/customers?query=0701000009", headers=OFFICER).json()["items"]
    assert [c["id"] for c in found] == [newest["id"]]
    assert client.get("/v1/customers?query=nobody-at-all", headers=OFFICER).json() == {
        "items": [],
        "next_cursor": None,
    }

    [loan] = client.get("/v1/loans", headers=OFFICER).json()
    demo = client.get(f"/v1/customers/{loan['borrower_id']}", headers=OFFICER)
    assert demo.status_code == 200, demo.text
    body = demo.json()
    assert body["id"] == loan["borrower_id"] and body["identity"]["status"] == "verified"
    nin = body["identity"]["nin_masked"]
    assert nin is not None and nin.startswith("*") and not nin[-4:].startswith("*")
    assert {c["kind"] for c in body["consents"]} >= {"privacy_notice", "marketing"}
    assert {"identity_history", "invite_code", "referred", "referral_code_used", "profile"} <= set(
        body
    )
    assert client.get("/v1/customers/not-an-id", headers=OFFICER).status_code == 404
    paged = client.get("/v1/customers?limit=1", headers=OPS).json()
    assert paged["next_cursor"] and not paged["items"][0]["phone"].startswith("*")
    more = client.get(f"/v1/customers?limit=1&cursor={paged['next_cursor']}", headers=OPS)
    assert [c["id"] for c in more.json()["items"]] == [loan["borrower_id"]]
    assert client.get("/v1/customers?cursor=%%%", headers=OPS).status_code == 422


def test_auditors_and_credit_managers_read_the_audit_log(client: TestClient) -> None:
    [loan] = client.get("/v1/loans", headers=OFFICER).json()
    response = client.get(f"/v1/audit-log?account_id={loan['borrower_id']}", headers=AUDITOR)
    assert response.status_code == 200, response.text
    items = response.json()["items"]
    assert items and all(e["account_id"] == loan["borrower_id"] for e in items)
    assert set(items[0]) == {"id", "occurred_at", "actor_id", "action", "account_id", "detail"}
    assert client.get("/v1/audit-log?limit=1", headers=CREDIT).json()["next_cursor"]
    assert client.get("/v1/audit-log?account_id=nope", headers=AUDITOR).status_code == 422


def test_customer_and_audit_reads_refuse_borrowers_and_other_roles(client: TestClient) -> None:
    borrower = borrower_headers(client)
    for path in ("/v1/customers", "/v1/audit-log"):
        assert client.get(path).status_code == 401, path
        assert client.get(path, headers=borrower).status_code == 403, path
    [loan] = client.get("/v1/loans", headers=OFFICER).json()
    customer = f"/v1/customers/{loan['borrower_id']}"
    assert client.get(customer, headers=borrower).status_code == 403


def test_admins_record_activation_follow_ups_over_http(client: TestClient) -> None:
    [loan] = client.get("/v1/loans", headers=OFFICER).json()
    url = f"/v1/customers/{loan['borrower_id']}/activation-follow-up"
    saved = client.put(url, json={"outcome": "contacted"}, headers=OFFICER)
    assert saved.status_code == 200, saved.text
    assert saved.json()["outcome"] == "contacted"
    listed = client.get("/v1/customers/activation-follow-ups", headers=AUDITOR)
    assert listed.status_code == 200 and listed.headers["cache-control"] == "no-store"
    assert [(f["customer_id"], f["outcome"]) for f in listed.json()["items"]] == [
        (loan["borrower_id"], "contacted")
    ]
    assert client.put(url, json={"outcome": "maybe"}, headers=OFFICER).status_code == 422
    assert client.put(url, json={"outcome": "contacted"}, headers=AUDITOR).status_code == 403
    borrower = borrower_headers(client)
    assert client.get("/v1/customers/activation-follow-ups", headers=borrower).status_code == 403
