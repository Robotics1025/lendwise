"""Loan products HTTP API with maker-checker publication (plan Task B3).

Rates, fees and bounds are TEST FIXTURES, not approved lending policy.
"""

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.loan_products.application.service import LoanProductService
from lending.loan_products.infrastructure.in_memory import InMemoryLoanProductStore
from lending.main import create_app
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
)
from lending.shared.presentation.auth import DevHeaderAuthenticator
from tests.support import FixedClock, make_origination_service

BASE = "/v1/loan-products"
MAKER = {"X-Dev-Actor-Id": "pm-1", "X-Dev-Actor-Roles": "product_manager"}
OTHER_MAKER = {"X-Dev-Actor-Id": "pm-2", "X-Dev-Actor-Roles": "product_manager"}
APPROVER = {"X-Dev-Actor-Id": "approver-1", "X-Dev-Actor-Roles": "product_approver"}
MAKER_AND_APPROVER = {
    "X-Dev-Actor-Id": "pm-1",
    "X-Dev-Actor-Roles": "product_manager,product_approver",
}
OFFICER = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "loan_officer"}
BORROWER = {"X-Dev-Actor-Id": "borrower-1", "X-Dev-Actor-Roles": "borrower"}


def key(headers: dict[str, str], value: str) -> dict[str, str]:
    return {**headers, "Idempotency-Key": value}


def terms_body(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "currency": "UGX",
        "min_amount": "100000",
        "max_amount": "5000000",
        "term_unit": "month",
        "allowed_terms": [1],
        "repayment_style": "monthly_instalments",
        "monthly_interest_rate": "2.5",
        "interest_basis": "reducing",
        "fees": [{"name": "processing", "kind": "fixed", "value": "5000"}],
    }
    body.update(overrides)
    return body


@pytest.fixture
def client() -> Iterator[TestClient]:
    clock = FixedClock()
    products = LoanProductService(uow_factory=InMemoryLoanProductStore().unit_of_work, clock=clock)
    origination = make_origination_service(
        uow_factory=InMemoryOriginationStore().unit_of_work,
        catalog=InMemoryProductCatalog([]),
        clock=clock,
    )
    app = create_app(
        origination_service=origination,
        authenticator=DevHeaderAuthenticator(),
        loan_product_service=products,
    )
    with TestClient(app) as test_client:
        yield test_client


def draft(client: TestClient, headers: dict[str, str] = MAKER, k: str = "draft-key-1") -> Any:
    return client.post(f"{BASE}/personal-loan/drafts", json=terms_body(), headers=key(headers, k))


def publish(
    client: TestClient, headers: dict[str, str] = APPROVER, k: str = "publish-key-1"
) -> Any:
    return client.post(
        f"{BASE}/personal-loan/versions/1/publication",
        json={"approval_reference": "POL-2026-001"},
        headers=key(headers, k),
    )


def test_draft_then_publish_happy_path(client: TestClient) -> None:
    drafted = draft(client)
    assert drafted.status_code == 201
    assert drafted.json()["status"] == "draft"
    assert drafted.json()["terms"]["monthly_interest_rate"] == "2.5000"
    assert drafted.json()["terms"]["annual_interest_rate"] == "30.0000"

    published = publish(client)

    assert published.status_code == 200
    body = published.json()
    assert (body["status"], body["open_for_applications"]) == ("published", True)
    assert body["approval"]["approver_id"] == "approver-1"
    assert body["approval"]["reference"] == "POL-2026-001"
    [listed] = client.get(f"{BASE}/published").json()
    assert (listed["product_id"], listed["version"]) == ("personal-loan", 1)
    assert listed["fees"] == [{"name": "processing", "kind": "fixed", "value": "5000"}]


def test_author_publishing_own_draft_is_domain_rule_violation(client: TestClient) -> None:
    draft(client, headers=MAKER_AND_APPROVER)

    response = publish(client, headers=MAKER_AND_APPROVER)

    assert response.status_code == 422
    assert response.json()["error"] == "domain_rule_violation"


def test_product_manager_without_approver_role_cannot_publish(client: TestClient) -> None:
    draft(client)

    response = publish(client, headers=OTHER_MAKER)

    assert response.status_code == 403
    assert response.json()["error"] == "permission_denied"


def test_borrower_cannot_list_products(client: TestClient) -> None:
    response = client.get(BASE, headers=BORROWER)

    assert response.status_code == 403


def test_listing_requires_authentication(client: TestClient) -> None:
    assert client.get(BASE).status_code == 401


def test_replay_with_same_key_returns_identical_body(client: TestClient) -> None:
    first = draft(client)
    second = draft(client)
    assert (second.status_code, second.json()) == (201, first.json())

    first_publish = publish(client)
    assert publish(client).json() == first_publish.json()


def test_key_reuse_with_different_body_conflicts(client: TestClient) -> None:
    draft(client)
    response = client.post(
        f"{BASE}/personal-loan/drafts",
        json=terms_body(monthly_interest_rate="3"),
        headers=key(MAKER, "draft-key-1"),
    )
    assert (response.status_code, response.json()["error"]) == (409, "idempotency_conflict")


def test_writes_require_an_idempotency_key(client: TestClient) -> None:
    response = client.post(f"{BASE}/personal-loan/drafts", json=terms_body(), headers=MAKER)
    assert response.status_code == 422


def test_revise_draft(client: TestClient) -> None:
    draft(client)

    response = client.patch(
        f"{BASE}/personal-loan/drafts/1",
        json=terms_body(monthly_interest_rate="2.75", interest_basis="flat", fees=[]),
        headers=key(OTHER_MAKER, "revise-key-1"),
    )

    assert response.status_code == 200
    assert response.json()["terms"]["monthly_interest_rate"] == "2.7500"
    assert response.json()["terms"]["interest_basis"] == "flat"
    assert response.json()["authors"] == ["pm-1", "pm-2"]


def test_retire_requires_approver_who_did_not_author_it(client: TestClient) -> None:
    draft(client)
    publish(client)
    url = f"{BASE}/personal-loan/versions/1/retirement"

    by_maker = client.post(url, json={"reason": "superseded"}, headers=key(MAKER, "retire-key-1"))
    by_approver = client.post(
        url, json={"reason": "superseded"}, headers=key(APPROVER, "retire-key-1")
    )

    assert by_maker.status_code == 403
    assert by_approver.status_code == 200
    assert by_approver.json()["status"] == "retired"
    assert client.get(f"{BASE}/published").json() == []


def test_staff_reader_sees_published_versions_but_not_drafts(client: TestClient) -> None:
    draft(client)
    publish(client)
    draft(client, k="draft-key-2")

    officer_view = client.get(BASE, headers=OFFICER).json()
    maker_view = client.get(f"{BASE}/personal-loan", headers=MAKER).json()

    assert [v["status"] for v in officer_view[0]["versions"]] == ["published"]
    assert [v["status"] for v in maker_view["versions"]] == ["published", "draft"]


def test_unknown_product_is_404(client: TestClient) -> None:
    assert client.get(f"{BASE}/nope", headers=MAKER).status_code == 404


@pytest.mark.parametrize(
    "overrides",
    [
        {"min_amount": 100000},
        {"monthly_interest_rate": 2.5},
        {"interest_basis": "balloon"},
        {"fees": [{"name": "x", "kind": "fixed", "value": 5000}]},
        {"annual_interest_rate": "30"},
    ],
)
def test_malformed_terms_are_rejected(client: TestClient, overrides: dict[str, Any]) -> None:
    response = client.post(
        f"{BASE}/personal-loan/drafts", json=terms_body(**overrides), headers=key(MAKER, "k-12345")
    )
    assert response.status_code == 422


def test_publishing_above_the_interest_cap_is_rate_above_cap(client: TestClient) -> None:
    client.post(
        f"{BASE}/personal-loan/drafts",
        json=terms_body(monthly_interest_rate="3"),
        headers=key(MAKER, "draft-key-cap"),
    )

    response = publish(client)

    assert response.status_code == 422
    assert response.json()["error"] == "rate_above_cap"
    assert response.json()["cap"] == "2.8"


def test_a_term_longer_than_a_month_is_term_too_long(client: TestClient) -> None:
    response = client.post(
        f"{BASE}/personal-loan/drafts",
        json=terms_body(allowed_terms=[1, 2, 3]),
        headers=key(MAKER, "draft-key-long"),
    )

    assert response.status_code == 422
    body = response.json()
    assert (body["error"], body["maximum"], body["term_unit"]) == ("term_too_long", 1, "month")
    assert "longer than a month" in body["detail"]


def test_a_term_shorter_than_7_days_is_term_too_short(client: TestClient) -> None:
    response = client.post(
        f"{BASE}/quick-loan/drafts",
        json=terms_body(
            term_unit="day",
            allowed_terms=[3, 14],
            interest_basis="flat",
            repayment_style="weekly_instalments",
        ),
        headers=key(MAKER, "draft-key-short"),
    )

    assert response.status_code == 422
    body = response.json()
    assert (body["error"], body["minimum"], body["term_unit"]) == ("term_too_short", 7, "day")


def test_day_product_cannot_use_monthly_instalments_over_http(client: TestClient) -> None:
    response = client.post(
        f"{BASE}/quick-loan/drafts",
        json=terms_body(term_unit="day", allowed_terms=[7, 30], interest_basis="flat"),
        headers=key(MAKER, "draft-key-day"),
    )
    assert (response.status_code, response.json()["error"]) == (422, "domain_rule_violation")


def test_old_term_bounds_are_rejected(client: TestClient) -> None:
    body = terms_body()
    del body["allowed_terms"]
    body |= {"min_term_months": 1, "max_term_months": 12}
    response = client.post(
        f"{BASE}/personal-loan/drafts", json=body, headers=key(MAKER, "draft-key-old")
    )
    assert response.status_code == 422
