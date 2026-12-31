"""Integration tests verifying the Support Assistant uses live, borrower-scoped data."""

from __future__ import annotations

from collections.abc import Iterator
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from lending.main import _compose
from tests.support_kyc import BACK, DETAILS, ONBOARDING, image_bytes, upload

MESSAGES = "/v1/me/assistant/messages"


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[TestClient]:
    for name in (
        "NOTIFY_PUSH",
        "NOTIFY_SMS",
        "NOTIFY_EMAIL",
        "SMTP_PASSWORD",
        "GEMINI_API_KEY",
        "GOOGLE_API_KEY",
        "GROQ_API_KEY",
    ):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.setenv("LOAN_TEST_AUTO_APPROVE", "+256701000031")
    monkeypatch.setenv("KYC_TEST_AUTO_APPROVE", "+256701000031")
    app = _compose(
        engine=None,
        dev_headers=True,
        seed_fixtures=True,
        seed_demo=False,
        kyc_default="filesystem",
        fake_sms=True,
        fake_mobile_money=True,
        fake_notifications=True,
    )
    with TestClient(app) as test_client:
        yield test_client


def _borrower(client: TestClient, phone: str) -> dict[str, str]:
    res = client.post("/v1/auth/phone", json={"id_token": f"dev-sms:{phone}", "pin": "4071"})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['token']}"}


def _activate_loan(client: TestClient, headers: dict[str, str], amount: str = "50000") -> str:
    onboarding = {**ONBOARDING, "mobile_money_number": "256701000031"}
    assert client.post("/v1/me/onboarding", json=onboarding, headers=headers).status_code == 200
    assert client.put("/v1/me/identity", json=DETAILS, headers=headers).status_code == 200
    assert upload(client, headers, "id_front", image_bytes()).status_code == 201
    assert upload(client, headers, "id_back", image_bytes(color=BACK)).status_code == 201
    submit_id = client.post(
        "/v1/me/identity/submission",
        headers={**headers, "Idempotency-Key": "id-sub-0001"},
    )
    assert submit_id.status_code == 200, submit_id.text
    assert submit_id.json()["status"] == "verified"

    terms_res = client.get("/v1/me/loan-terms", headers=headers)
    assert terms_res.status_code == 200, terms_res.text
    terms = terms_res.json()

    applied = client.post(
        "/v1/loan-applications",
        json={
            "product_id": terms["terms_id"],
            "product_version": terms["version"],
            "amount": amount,
            "currency": terms["currency"],
            "term": terms["allowed_terms"][0],
            "term_unit": terms["term_unit"],
            "applicant": {
                "income_source": "business",
                "monthly_income": "800000",
                "existing_loans": "0",
                "purpose": "stock",
            },
        },
        headers={**headers, "Idempotency-Key": "app-sub-0001"},
    )
    assert applied.status_code == 201, applied.text
    app_id = applied.json()["id"]

    apps = client.get("/v1/me/loan-applications", headers=headers)
    assert apps.status_code == 200, apps.text
    approved = next(
        (a for a in apps.json()["items"] if a["id"] == app_id and a["status"] == "approved"),
        None,
    )
    assert approved is not None, apps.json()
    offer = approved["offer"]

    accepted = client.post(
        f"/v1/loan-applications/{app_id}/offer/acceptance",
        json={
            "quote_total_repayable": offer["quote"]["total_repayable"],
            "confirmation_text": offer["confirmation_text_required"],
        },
        headers={**headers, "Idempotency-Key": "acc-0001"},
    )
    assert accepted.status_code == 200, accepted.text

    loans = client.get("/v1/me/loans", headers=headers)
    assert loans.status_code == 200, loans.text
    assert loans.json()[0]["status"] == "active"
    return str(loans.json()[0]["next_due_amount"])


def test_assistant_returns_exact_weekly_schedule_and_isolates_borrowers(
    client: TestClient,
) -> None:
    borrower_a = _borrower(client, "+256701000031")
    borrower_b = _borrower(client, "+256701000032")

    next_due = _activate_loan(client, borrower_a, "50000")
    formatted_due = f"{Decimal(next_due).quantize(Decimal('1')):,}"

    ask_a = client.post(
        MESSAGES,
        json={"conversation_id": None, "text": "What amount should I pay weekly?"},
        headers=borrower_a,
    )
    assert ask_a.status_code == 200, ask_a.text
    text_a = ask_a.json()["reply"]["text"]
    assert f"UGX {formatted_due}" in text_a
    assert "Week 1" in text_a
    assert DETAILS["nin"] not in text_a
    assert "256701000031" not in text_a

    # Borrower B must not see Borrower A's loan
    ask_b = client.post(
        MESSAGES,
        json={"conversation_id": None, "text": "What amount should I pay weekly?"},
        headers=borrower_b,
    )
    assert ask_b.status_code == 200, ask_b.text
    text_b = ask_b.json()["reply"]["text"]
    assert "don't have an active running loan" in text_b.lower()
    assert f"UGX {formatted_due}" not in text_b
