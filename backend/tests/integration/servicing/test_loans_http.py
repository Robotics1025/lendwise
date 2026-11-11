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


AUDITOR = {"X-Dev-Actor-Id": "auditor-1", "X-Dev-Actor-Roles": "auditor"}
PRODUCT = {"X-Dev-Actor-Id": "pm-1", "X-Dev-Actor-Roles": "product_manager"}


def borrower_headers(client: TestClient) -> dict[str, str]:
    session = client.post(
        "/v1/auth/phone", json={"id_token": "dev-sms:+256701000009", "pin": "4071"}
    ).json()
    return {"Authorization": f"Bearer {session['token']}"}


def test_staff_read_the_loan_detail_payments_collections_and_portfolio(
    client: TestClient,
) -> None:
    [loan] = client.get("/v1/loans", headers=OFFICER).json()
    by_borrower = client.get(f"/v1/loans?borrower_id={loan['borrower_id']}", headers=OFFICER)
    assert [x["id"] for x in by_borrower.json()] == [loan["id"]]
    assert client.get("/v1/loans?borrower_id=nobody", headers=OFFICER).json() == []

    detail = client.get(f"/v1/loans/{loan['id']}", headers=OFFICER)
    assert detail.status_code == 200, detail.text
    body = detail.json()
    assert set(body) == {"loan", "payments", "journal"}
    assert body["loan"]["id"] == loan["id"] and body["loan"]["pay_to"].startswith("*")
    [payout] = body["payments"]
    assert payout["kind"] == "payout" and payout["loan_id"] == loan["id"]
    assert payout["msisdn"].startswith("*") and len(body["journal"]) == 1
    as_ops = client.get(f"/v1/loans/{loan['id']}", headers=OPS).json()
    assert not as_ops["payments"][0]["msisdn"].startswith("*")
    assert client.get("/v1/loans/not-a-loan", headers=OFFICER).status_code == 404

    payments = client.get("/v1/payments?kind=payout&status=succeeded", headers=AUDITOR)
    assert payments.status_code == 200, payments.text
    assert [p["id"] for p in payments.json()["items"]] == [payout["id"]]
    assert payments.json()["next_offset"] is None
    assert client.get("/v1/payments?status=lost", headers=AUDITOR).status_code == 422
    assert client.get("/v1/payments?limit=0", headers=AUDITOR).status_code == 422

    collections = client.get("/v1/collections", headers=OFFICER)
    assert collections.status_code == 200
    assert collections.json() == {"items": [], "next_offset": None}

    portfolio = client.get("/v1/portfolio", headers=AUDITOR)
    assert portfolio.status_code == 200
    figures = portfolio.json()
    assert figures["loan_count"] == 1 and figures["loans_by_status"]["active"] == 1
    [ugx] = figures["currencies"]
    assert ugx["disbursed_total"] == loan["amount_received"]
    assert ugx["outstanding_balance"] == loan["balance"]
    assert [b["bucket"] for b in ugx["buckets"]] == ["1-7", "8-30", "31+"]


def test_only_operations_reconcile_a_payment(client: TestClient) -> None:
    [loan] = client.get("/v1/loans", headers=OFFICER).json()
    [payout] = client.get(f"/v1/loans/{loan['id']}", headers=OPS).json()["payments"]
    url = f"/v1/loans/{loan['id']}/payments/{payout['id']}/reconcile"
    assert client.post(url, headers=OFFICER).status_code == 403
    response = client.post(url, headers=OPS)
    assert response.status_code == 200, response.text
    assert response.json()["payments"][0]["status"] == "succeeded"
    missing = f"/v1/loans/{loan['id']}/payments/00000000-0000-4000-8000-00000000beef/reconcile"
    assert client.post(missing, headers=OPS).status_code == 404


def test_staff_loan_reads_refuse_borrowers_and_other_roles(client: TestClient) -> None:
    [loan] = client.get("/v1/loans", headers=OFFICER).json()
    paths = [
        f"/v1/loans/{loan['id']}",
        f"/v1/loans?borrower_id={loan['borrower_id']}",
        "/v1/payments",
        "/v1/collections",
        "/v1/portfolio",
    ]
    borrower = borrower_headers(client)
    for path in paths:
        assert client.get(path).status_code == 401, path
        assert client.get(path, headers=borrower).status_code == 403, path
        assert client.get(path, headers=PRODUCT).status_code == 403, path
    reconcile = f"/v1/loans/{loan['id']}/payments/{loan['id']}/reconcile"
    assert client.post(reconcile, headers=borrower).status_code == 403
    assert client.post(reconcile, headers=AUDITOR).status_code == 403
