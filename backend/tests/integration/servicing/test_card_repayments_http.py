"""Card repayments over HTTP (ADR 0017): the repayment call, the public return page, the
development-only test checkout and the provider wiring. Amounts are fixtures.
"""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from lending.main import card_checkout_from_env, create_app, create_dev_app
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
)
from lending.servicing.application.ports import CardCustomer
from lending.servicing.infrastructure.card_checkout import (
    FakeCardCheckout,
    UnconfiguredCardCheckout,
)
from lending.servicing.infrastructure.flutterwave import FlutterwaveCardCheckout
from lending.servicing.presentation.dev_card_checkout import install_dev_card_checkout
from lending.servicing.presentation.http import NOT_PAID, PAID
from lending.shared.application.security import Actor, Role
from lending.shared.domain.money import Money
from lending.shared.presentation.auth import DevHeaderAuthenticator
from tests.servicing_support import BORROWER, Harness, offer
from tests.support import make_origination_service

ME = {"X-Dev-Actor-Id": BORROWER, "X-Dev-Actor-Roles": "borrower"}
PROVIDER_ENV = (
    "LENDING_MOBILE_MONEY",
    "LENDING_FAKE_MOBILE_MONEY",
    "LENDING_PAYOUTS_APPROVED",
    "FLUTTERWAVE_SECRET_KEY",
    "IOTEC_CLIENT_ID",
    "IOTEC_CLIENT_SECRET",
    "IOTEC_WALLET_ID",
    "PUBLIC_API_URL",
)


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


def test_a_card_repayment_answers_with_a_pending_checkout(
    client: TestClient, harness: Harness
) -> None:
    response = repay(client, loan_id(harness), "key-00000001", method="card")
    assert response.status_code == 200, response.text
    body = response.json()
    [card] = [p for p in body["payments"] if p["method"] == "card"]
    assert card["status"] == "pending" and card["pay_from"] is None
    assert card["checkout_url"] == f"https://api.example.test/dev/card-checkout/{card['id']}"
    [payout] = [p for p in body["payments"] if p["kind"] == "payout"]
    assert payout["method"] == "mobile_money" and payout["checkout_url"] is None
    assert body["paid"] == "0"


def test_mobile_money_stays_the_default(client: TestClient, harness: Harness) -> None:
    response = repay(client, loan_id(harness), "key-00000001")
    assert response.status_code == 200, response.text
    [repayment] = [p for p in response.json()["payments"] if p["kind"] == "repayment"]
    assert repayment["method"] == "mobile_money" and repayment["checkout_url"] is None


def test_pay_from_with_a_card_and_unknown_methods_are_refused(
    client: TestClient, harness: Harness
) -> None:
    loan = loan_id(harness)
    with_number = repay(client, loan, "key-00000001", method="card", pay_from="0701000123")
    assert with_number.status_code == 422
    assert "pay_from is only allowed with mobile_money" in with_number.text
    assert repay(client, loan, "key-00000002", method="cheque").status_code == 422
    assert harness.cards.checkouts == {}


def test_no_checkout_link_answers_502_and_nothing_implies_success(
    client: TestClient, harness: Harness
) -> None:
    harness.cards.unreachable = True
    response = repay(client, loan_id(harness), "key-00000001", method="card")
    assert response.status_code == 502
    assert response.json()["error"] == "card_checkout_unavailable"
    assert "nothing was paid" in response.json()["detail"]
    assert "payments" not in response.json()


def test_the_return_page_asks_the_provider_not_the_link(
    client: TestClient, harness: Harness
) -> None:
    loan = loan_id(harness)
    [card] = [
        p
        for p in repay(client, loan, "k-000001", method="card").json()["payments"]
        if p["method"] == "card"
    ]
    lying = client.get(f"/v1/payments/card/return?tx_ref={card['id']}&status=successful")
    assert lying.status_code == 200 and NOT_PAID in lying.text
    assert lying.headers["cache-control"] == "no-store"
    harness.cards.settle(card["id"], "success")
    paid = client.get(f"/v1/payments/card/return?tx_ref={card['id']}&status=cancelled")
    assert PAID in paid.text
    assert client.get(f"/v1/me/loans/{loan}", headers=ME).json()["paid"] == "10000"
    assert NOT_PAID in client.get("/v1/payments/card/return?tx_ref=nonsense").text
    assert NOT_PAID in client.get("/v1/payments/card/return").text


def test_the_test_checkout_is_not_part_of_the_api(client: TestClient) -> None:
    assert client.get("/dev/card-checkout/anything").status_code == 404


# --- Development app and production safety -------------------------------------------------


@pytest.fixture
def dev_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> pytest.MonkeyPatch:
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    for name in (*PROVIDER_ENV, "DATABASE_URL", "LENDING_SEED_DEMO", "KYC_STORAGE"):
        monkeypatch.delenv(name, raising=False)
    return monkeypatch


def test_the_dev_app_serves_a_test_checkout_that_settles_the_fake(
    dev_env: pytest.MonkeyPatch,
) -> None:
    app = create_dev_app()
    cards = app.state.card_checkout
    assert isinstance(cards, FakeCardCheckout)
    url = cards.start("ref-1", Money.of(10000, "UGX"), CardCustomer("x", "+256772123456"))
    assert url == "http://127.0.0.1:8019/dev/card-checkout/ref-1"
    with TestClient(app) as client:
        page = client.get("/dev/card-checkout/ref-1")
        assert page.status_code == 200
        assert "UGX 10,000" in page.text and "Pay with test card" in page.text
        assert "Decline" in page.text
        assert client.get("/dev/card-checkout/missing").status_code == 404
        bad = client.post("/dev/card-checkout/ref-1", data={"outcome": "maybe"})
        assert bad.status_code == 422
        done = client.post(
            "/dev/card-checkout/ref-1", data={"outcome": "success"}, follow_redirects=False
        )
        assert done.status_code == 303
        assert done.headers["location"] == (
            "/v1/payments/card/return?tx_ref=ref-1&status=successful"
        )
    assert cards.status("ref-1")[0].value == "succeeded"


def test_the_test_checkout_can_never_be_mounted_outside_development(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for value in ("production", ""):
        monkeypatch.setenv("LENDING_ENV", value)
        with pytest.raises(RuntimeError, match="development only"):
            install_dev_card_checkout(FastAPI(), FakeCardCheckout())
    monkeypatch.delenv("LENDING_ENV")
    with pytest.raises(RuntimeError, match="development only"):
        install_dev_card_checkout(FastAPI(), FakeCardCheckout())


def test_production_wiring_never_gets_the_fake_checkout(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for name in PROVIDER_ENV:
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("LENDING_MOBILE_MONEY", "fake")
    monkeypatch.setenv("LENDING_FAKE_MOBILE_MONEY", "1")
    assert isinstance(card_checkout_from_env(fake_allowed=False), UnconfiguredCardCheckout)


# --- Which card checkout is wired -----------------------------------------------------------


@pytest.fixture
def provider_env(monkeypatch: pytest.MonkeyPatch) -> pytest.MonkeyPatch:
    for name in PROVIDER_ENV:
        monkeypatch.delenv(name, raising=False)
    return monkeypatch


def test_card_checkout_follows_the_mobile_money_provider(
    provider_env: pytest.MonkeyPatch,
) -> None:
    assert isinstance(card_checkout_from_env(fake_allowed=True), FakeCardCheckout)
    provider_env.setenv("LENDING_MOBILE_MONEY", "iotec")
    assert isinstance(card_checkout_from_env(fake_allowed=True), UnconfiguredCardCheckout)
    provider_env.setenv("LENDING_MOBILE_MONEY", "flutterwave")
    assert isinstance(card_checkout_from_env(fake_allowed=True), UnconfiguredCardCheckout)
    provider_env.setenv("FLUTTERWAVE_SECRET_KEY", "FLWSECK_TEST-x")
    provider_env.setenv("PUBLIC_API_URL", "https://api.example.test/")
    cards = card_checkout_from_env(fake_allowed=True)
    assert isinstance(cards, FlutterwaveCardCheckout)
    assert cards._redirect_url == "https://api.example.test/v1/payments/card/return"


def test_flutterwave_card_keys_follow_the_payout_rules(
    provider_env: pytest.MonkeyPatch,
) -> None:
    provider_env.setenv("FLUTTERWAVE_SECRET_KEY", "FLWSECK_TEST-x")
    assert isinstance(card_checkout_from_env(fake_allowed=False), UnconfiguredCardCheckout)
    provider_env.setenv("LENDING_PAYOUTS_APPROVED", "1")
    assert isinstance(card_checkout_from_env(fake_allowed=False), FlutterwaveCardCheckout)
    provider_env.delenv("LENDING_PAYOUTS_APPROVED", raising=False)
    provider_env.setenv("FLUTTERWAVE_SECRET_KEY", "FLWSECK-live")
    assert isinstance(card_checkout_from_env(fake_allowed=True), UnconfiguredCardCheckout)
    provider_env.setenv("LENDING_PAYOUTS_APPROVED", "1")
    assert isinstance(card_checkout_from_env(fake_allowed=False), FlutterwaveCardCheckout)
