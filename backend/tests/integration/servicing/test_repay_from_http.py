"""`pay_from` on POST /v1/me/loans/{id}/repayments (ADR 0015). Amounts are fixtures."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.main import create_app
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
)
from lending.shared.application.security import Actor, Role
from lending.shared.presentation.auth import DevHeaderAuthenticator
from tests.servicing_support import BORROWER, PHONE, Harness, offer
from tests.support import make_origination_service

ME = {"X-Dev-Actor-Id": BORROWER, "X-Dev-Actor-Roles": "borrower"}


@pytest.fixture
def harness() -> Harness:
    h = Harness()
    h.offers.items.append(offer())
    return h


@pytest.fixture
def client(harness: Harness) -> Iterator[TestClient]:
    origination = make_origination_service(
        uow_factory=InMemoryOriginationStore().unit_of_work,
        catalog=InMemoryProductCatalog([]),
        clock=harness.clock,
    )
    app = create_app(
        origination_service=origination,
        authenticator=DevHeaderAuthenticator(),
        servicing_service=harness.service,
    )
    with TestClient(app) as test_client:
        yield test_client


def loan_id(harness: Harness) -> str:
    [loan] = harness.service.my_loans(Actor(BORROWER, frozenset({Role.BORROWER})))
    return loan.id


def repay(client: TestClient, loan: str, key: str, **body: Any) -> Any:
    return client.post(
        f"/v1/me/loans/{loan}/repayments",
        json={"amount": "10000", **body},
        headers={**ME, "Idempotency-Key": key},
    )


def test_repaying_from_a_chosen_number(client: TestClient, harness: Harness) -> None:
    loan = loan_id(harness)
    response = repay(client, loan, "key-00000001", pay_from="0701000123")
    assert response.status_code == 200, response.text
    body = response.json()
    payments = {p["kind"]: p for p in body["payments"]}
    assert payments["repayment"]["pay_from"] == "+256701000123"
    assert payments["repayment"]["status"] == "succeeded"
    assert payments["payout"]["pay_from"] is None
    assert body["paid"] == "10000" and body["pay_to"] == PHONE


def test_without_pay_from_the_loan_number_pays(client: TestClient, harness: Harness) -> None:
    response = repay(client, loan_id(harness), "key-00000001")
    assert response.status_code == 200, response.text
    [repayment] = [p for p in response.json()["payments"] if p["kind"] == "repayment"]
    assert repayment["pay_from"] == PHONE


def test_other_networks_and_bad_values_are_refused(client: TestClient, harness: Harness) -> None:
    loan = loan_id(harness)
    other = repay(client, loan, "key-00000001", pay_from="0712000123")
    assert other.status_code == 422
    assert "only MTN and Airtel mobile money numbers are supported" in other.text
    assert repay(client, loan, "key-00000002", pay_from="").status_code == 422
    assert repay(client, loan, "key-00000003", pay_from=772123456).status_code == 422
    assert [r for r in harness.money.requests.values() if r[0] == "collection"] == []


def test_the_fake_failing_number_fails_the_repayment(client: TestClient, harness: Harness) -> None:
    response = repay(client, loan_id(harness), "key-00000001", pay_from="0772000991")
    assert response.status_code == 200, response.text
    [repayment] = [p for p in response.json()["payments"] if p["kind"] == "repayment"]
    assert repayment["status"] == "failed" and response.json()["paid"] == "0"
