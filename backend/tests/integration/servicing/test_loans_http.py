"""Loans over HTTP through the full development wiring (fake SMS, fake mobile money)."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from lending.main import _compose

OFFICER = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "loan_officer"}
OPS = {"X-Dev-Actor-Id": "ops-1", "X-Dev-Actor-Roles": "operations"}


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


def test_the_demo_accepted_offer_is_paid_out_and_listed_for_staff(client: TestClient) -> None:
    response = client.get("/v1/loans", headers=OFFICER)
    assert response.status_code == 200, response.text
    [loan] = response.json()
    assert loan["status"] == "active" and loan["payout_status"] == "succeeded"
    assert loan["balance"] == loan["total_repayable"]
    assert client.get("/v1/loans?status=repaid", headers=OFFICER).json() == []


def test_loans_need_a_session_and_a_staff_role(client: TestClient) -> None:
    assert client.get("/v1/me/loans").status_code == 401
    assert client.get("/v1/loans").status_code == 401
    product = {"X-Dev-Actor-Id": "pm-1", "X-Dev-Actor-Roles": "product_manager"}
    assert client.get("/v1/loans", headers=product).status_code == 403


def test_a_borrower_signs_in_and_sees_no_loans(client: TestClient) -> None:
    session = client.post(
        "/v1/auth/phone", json={"id_token": "dev-sms:+256701000009", "pin": "4071"}
    ).json()
    headers = {"Authorization": f"Bearer {session['token']}"}
    assert client.get("/v1/me/loans", headers=headers).json() == []
    missing = client.post(
        "/v1/me/loans/00000000-0000-4000-8000-00000000abcd/repayments",
        json={"amount": "1000"},
        headers={**headers, "Idempotency-Key": "key-00000001"},
    )
    assert missing.status_code == 404
    unkeyed = client.post(
        "/v1/me/loans/00000000-0000-4000-8000-00000000abcd/repayments",
        json={"amount": "1000"},
        headers=headers,
    )
    assert unkeyed.status_code == 422


def test_releasing_a_payout_on_an_active_loan_conflicts(client: TestClient) -> None:
    [loan] = client.get("/v1/loans", headers=OFFICER).json()
    response = client.post(f"/v1/loans/{loan['id']}/payout", headers=OPS)
    assert response.status_code == 409
