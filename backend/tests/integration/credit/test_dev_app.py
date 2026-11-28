"""The dev app seeds the placeholder limit policy and applies limits end to end (ADR 0007)."""

from __future__ import annotations

from collections.abc import Iterator
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.main import create_dev_app, interest_cap_monthly
from tests.support_auth import sign_up_and_in
from tests.support_kyc import submit_identity

APPLICANT = {
    "income_source": "salaried",
    "monthly_income": "1500000",
    "existing_loans": "0",
    "purpose": "Stock for my shop",
    "weekly_affordable_repayment": "60000",
}


@pytest.fixture
def dev_client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[TestClient]:
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    monkeypatch.setenv("LENDING_FAKE_SMS", "1")  # email borrowers prove their phone (ADR 0022)
    for name in ("DATABASE_URL", "SMTP_PASSWORD", "LENDING_SEED_DEMO", "INTEREST_CAP_MONTHLY"):
        monkeypatch.delenv(name, raising=False)
    with TestClient(create_dev_app()) as client:
        yield client


def apply(client: TestClient, headers: dict[str, str], amount: str, key: str) -> Any:
    terms = client.get("/v1/me/loan-terms", headers=headers).json()
    return client.post(
        "/v1/loan-applications",
        json={
            "product_id": terms["terms_id"],
            "product_version": terms["version"],
            "amount": amount,
            "currency": "UGX",
            "term": 28,
            "term_unit": "day",
            "applicant": APPLICANT,
        },
        headers={**headers, "Idempotency-Key": key},
    )


def test_dev_app_seeds_the_placeholder_policy(dev_client: TestClient) -> None:
    staff = {"X-Dev-Actor-Id": "au-1", "X-Dev-Actor-Roles": "auditor"}
    [policy] = dev_client.get("/v1/limit-policies", headers=staff).json()
    assert (policy["author_id"], policy["approver_id"], policy["status"]) == (
        "system-seed",
        "system-seed-approver",
        "published",
    )
    assert [lv["limit"] for lv in policy["levels"]] == [
        "100000",
        "200000",
        "400000",
        "700000",
        "1000000",
        "2000000",
    ]
    assert (policy["start_level"], policy["default_after_days"]) == (1, 30)


def test_borrower_applies_for_a_day_loan_within_their_limit(
    dev_client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    borrower = sign_up_and_in(dev_client, caplog)
    submit_identity(dev_client, borrower)
    me = dev_client.get("/v1/me/borrowing-limit", headers=borrower).json()
    assert (me["limit"], me["level"]) == ("100000", 1)
    terms = dev_client.get("/v1/me/loan-terms", headers=borrower).json()
    assert terms == {
        "terms_id": "level-1",
        "version": 1,
        "level": 1,
        "currency": "UGX",
        "min_amount": "50000",
        "max_amount": "100000",
        "term_unit": "day",
        "allowed_terms": [7, 14, 21, 28],
        "repayment_style": "weekly_instalments",
        "monthly_interest_rate": "2.5",
        "interest_basis": "flat",
        "fees": [],
        "late_fee_percent": "2",
        "frozen": False,
    }

    above = apply(dev_client, borrower, "150000", "apply-key-1")
    assert above.status_code == 422
    assert above.json() == {
        "error": "amount_above_limit",
        "detail": above.json()["detail"],
        "limit": "100000",
    }

    within = apply(dev_client, borrower, "100000", "apply-key-2")
    assert within.status_code == 201, within.text
    body = within.json()
    assert (body["term"], body["term_unit"], body["product_id"]) == (28, "day", "level-1")


def test_demo_borrower_gets_an_audited_manual_limit(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.setenv("LENDING_SEED_DEMO", "1")
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("SMTP_PASSWORD", raising=False)
    with TestClient(create_dev_app()) as client:
        officer = {"X-Dev-Actor-Id": "lo-1", "X-Dev-Actor-Roles": "loan_officer"}
        demo = "00000000-0000-4000-8000-00000000de01"
        view = client.get(f"/v1/borrowers/{demo}/borrowing-limit", headers=officer).json()
        assert (view["limit"], view["source"]) == ("2000000", "manual")
        assert view["history"][0]["actor_id"] == "demo-credit-manager"
        listed = client.get("/v1/loan-applications", headers=officer).json()["items"]
        assert len(listed) == 6


@pytest.mark.parametrize(("raw", "cap"), [("", "2.8"), ("2.5", "2.5"), (" 3 ", "3")])
def test_interest_cap_comes_from_the_environment(
    monkeypatch: pytest.MonkeyPatch, raw: str, cap: str
) -> None:
    monkeypatch.setenv("INTEREST_CAP_MONTHLY", raw)
    assert interest_cap_monthly() == Decimal(cap)


@pytest.mark.parametrize("raw", ["abc", "-1", "101", "NaN"])
def test_bad_interest_cap_fails_fast(monkeypatch: pytest.MonkeyPatch, raw: str) -> None:
    monkeypatch.setenv("INTEREST_CAP_MONTHLY", raw)
    with pytest.raises(RuntimeError, match="INTEREST_CAP_MONTHLY"):
        interest_cap_monthly()


def test_applying_with_another_levels_price_is_refused(
    dev_client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    """ADR 0032: a level-1 borrower cannot apply with level 5's price."""
    borrower = sign_up_and_in(dev_client, caplog)
    submit_identity(dev_client, borrower)
    response = dev_client.post(
        "/v1/loan-applications",
        json={
            "product_id": "level-5",
            "product_version": 1,
            "amount": "100000",
            "currency": "UGX",
            "term": 28,
            "term_unit": "day",
            "applicant": APPLICANT,
        },
        headers={**borrower, "Idempotency-Key": "apply-key-9"},
    )
    assert (response.status_code, response.json()["error"]) == (409, "pricing_changed")
