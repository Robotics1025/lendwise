"""POST /v1/loan-quotes and GET /v1/loan-products/published (plan Task B2)."""

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.main import create_app, create_dev_app
from lending.origination.domain.loan_application import ProductTerms
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
)
from lending.shared.presentation.auth import DevHeaderAuthenticator
from tests.support import FixedClock, make_origination_service

QUOTES = "/v1/loan-quotes"


@pytest.fixture
def client(
    store: InMemoryOriginationStore, clock: FixedClock, personal_loan_v1: ProductTerms
) -> Iterator[TestClient]:
    service = make_origination_service(
        uow_factory=store.unit_of_work,
        catalog=InMemoryProductCatalog([personal_loan_v1]),
        clock=clock,
    )
    app = create_app(origination_service=service, authenticator=DevHeaderAuthenticator())
    with TestClient(app) as test_client:
        yield test_client


def quote_body(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "product_id": "personal-loan",
        "product_version": 1,
        "amount": "1000000",
        "term_months": 6,
    }
    body.update(overrides)
    return body


def test_quote_returns_pinned_schedule_without_authentication(client: TestClient) -> None:
    response = client.post(QUOTES, json=quote_body())

    assert response.status_code == 200
    principals = ["156550", "160464", "164475", "168587", "172802", "177122"]
    interests = ["25000", "21086", "17075", "12963", "8748", "4428"]
    due_dates = ["2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01", "2027-04-01"]
    assert response.json() == {
        "product_id": "personal-loan",
        "product_version": 1,
        "currency": "UGX",
        "principal": "1000000",
        "amount_received": "1000000",
        "fees": [],
        "total_interest": "89300",
        "total_repayable": "1089300",
        "total_cost_of_credit": "89300",
        "monthly_interest_rate": "2.5000",
        "annual_interest_rate": "30.0000",
        "interest_basis": "reducing",
        "first_due_date": "2026-11-01",
        "instalments": [
            {
                "number": k + 1,
                "due_date": due_dates[k],
                "principal": principals[k],
                "interest": interests[k],
                "amount": "181550",
            }
            for k in range(6)
        ],
        "quoted_at": "2026-10-01T09:00:00+00:00",
    }


@pytest.mark.parametrize("amount", [1000000, 1000000.0])
def test_numeric_amount_is_rejected(client: TestClient, amount: object) -> None:
    assert client.post(QUOTES, json=quote_body(amount=amount)).status_code == 422


@pytest.mark.parametrize("amount", ["1,000,000", "", "1e6", "-5", "abc"])
def test_malformed_amount_is_rejected(client: TestClient, amount: str) -> None:
    assert client.post(QUOTES, json=quote_body(amount=amount)).status_code == 422


def test_unknown_product_version_is_404(client: TestClient) -> None:
    response = client.post(QUOTES, json=quote_body(product_version=2))

    assert response.status_code == 404
    assert response.json()["error"] == "not_found"


@pytest.mark.parametrize(("amount", "term"), [("5000001", 6), ("99999", 6), ("1000000", 13)])
def test_amount_or_term_out_of_range_is_domain_rule_violation(
    client: TestClient, amount: str, term: int
) -> None:
    response = client.post(QUOTES, json=quote_body(amount=amount, term_months=term))

    assert response.status_code == 422
    assert response.json()["error"] == "domain_rule_violation"


def test_unknown_fields_are_rejected(client: TestClient) -> None:
    assert client.post(QUOTES, json=quote_body(rate="0")).status_code == 422


# --- Published products (dev app seeds personal-loan v1 from config) -----------------------


@pytest.fixture
def dev_client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("LENDING_SEED_DEMO", raising=False)
    with TestClient(create_dev_app()) as test_client:
        yield test_client


def test_published_products_list_the_seeded_dev_product(dev_client: TestClient) -> None:
    response = dev_client.get("/v1/loan-products/published")

    assert response.status_code == 200
    [product] = response.json()
    published_at = product.pop("published_at")
    assert published_at.endswith("+00:00")
    assert product == {
        "product_id": "personal-loan",
        "version": 1,
        "currency": "UGX",
        "min_amount": "100000",
        "max_amount": "5000000",
        "min_term_months": 1,
        "max_term_months": 12,
        "monthly_interest_rate": "2.5000",
        "annual_interest_rate": "30.0000",
        "interest_basis": "reducing",
        "fees": [],
    }


def test_dev_app_quotes_the_seeded_product(dev_client: TestClient) -> None:
    response = dev_client.post(QUOTES, json=quote_body())

    assert response.status_code == 200
    assert response.json()["total_repayable"] == "1089300"
