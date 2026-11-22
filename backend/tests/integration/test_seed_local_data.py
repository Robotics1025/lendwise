"""The local test-data seeder drives the real HTTP API and leaves every kind of record staff see.

All people, numbers and NINs it creates are fake. It only ever targets a development server.
"""

from __future__ import annotations

import importlib.util
import sys
from collections import Counter
from collections.abc import Iterator
from pathlib import Path
from types import ModuleType

import pytest
from fastapi.testclient import TestClient

from lending.main import _compose

OFFICER = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "loan_officer"}
OPERATIONS = {"X-Dev-Actor-Id": "ops-1", "X-Dev-Actor-Roles": "operations"}


def load_seeder() -> ModuleType:
    path = Path(__file__).resolve().parents[2] / "scripts" / "seed_local_data.py"
    spec = importlib.util.spec_from_file_location("seed_local_data", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # dataclasses look their module up here
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[TestClient]:
    for name in ("NOTIFY_PUSH", "NOTIFY_SMS", "NOTIFY_EMAIL", "SMTP_PASSWORD", "DATABASE_URL"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.setenv("KYC_AUTO_REVIEW", "fake")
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


def test_seed_creates_every_stage_staff_work_with(client: TestClient) -> None:
    summary = load_seeder().seed(client)

    applications = client.get("/v1/loan-applications?limit=100", headers=OFFICER).json()["items"]
    statuses = Counter(a["status"] for a in applications)
    assert statuses["submitted"] >= 2
    assert statuses["in_review"] >= 1
    assert statuses["approved"] >= 1
    assert statuses["rejected"] >= 1
    assert statuses["offer_accepted"] >= 4

    loans = client.get("/v1/loans?limit=200", headers=OPERATIONS).json()
    loan_statuses = Counter(loan["status"] for loan in loans)
    assert loan_statuses["active"] >= 2
    assert loan_statuses["repaid"] >= 1
    assert loan_statuses["payout_failed"] >= 1
    assert any(float(loan["paid"]) > 0 and loan["status"] == "active" for loan in loans)

    reviews = client.get("/v1/identity-reviews?status=pending", headers=OFFICER).json()
    assert len(reviews["items"]) >= 2

    tickets = client.get("/v1/support/tickets?limit=50", headers=OPERATIONS).json()["items"]
    assert len(tickets) >= 3
    assert {t["status"] for t in tickets} >= {"open", "answered"}

    assert summary["borrowers"] >= 12


def test_seed_runs_twice_without_duplicating_people(client: TestClient) -> None:
    seeder = load_seeder()
    seeder.seed(client)
    first = client.get("/v1/customers?limit=100", headers=OFFICER).json()["items"]
    seeder.seed(client)
    second = client.get("/v1/customers?limit=100", headers=OFFICER).json()["items"]
    assert len(second) == len(first)


def test_seed_applies_only_with_terms_within_a_month(client: TestClient) -> None:
    load_seeder().seed(client)
    applications = client.get("/v1/loan-applications?limit=100", headers=OFFICER).json()["items"]
    assert applications
    for application in applications:
        days_per_unit = {"day": 1, "month": 30}[application["term_unit"]]
        assert 7 <= application["term"] * days_per_unit <= 30


def test_seed_skips_published_products_longer_than_a_month() -> None:
    seeder = load_seeder()
    stale = {"product_id": "old-quick", "term_unit": "day", "allowed_terms": [61, 75, 90]}
    fine = {"product_id": "quick-loan", "term_unit": "day", "allowed_terms": [7, 14, 21, 30]}
    assert seeder.pick_product([stale, fine]) == fine
    with pytest.raises(SystemExit, match="within a month"):
        seeder.pick_product([stale])


def test_seed_refuses_a_non_local_server() -> None:
    seeder = load_seeder()
    with pytest.raises(SystemExit):
        seeder.check_target("https://lendwise-api.lendwise.workers.dev")
