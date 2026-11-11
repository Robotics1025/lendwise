"""Flutterwave Standard (hosted card checkout) against a mock transport. No network, no keys."""

from __future__ import annotations

import json
from typing import Any

import httpx
import pytest

from lending.servicing.application.ports import CardCustomer, CheckoutRefused
from lending.servicing.domain.loan import AttemptStatus
from lending.servicing.infrastructure.flutterwave import (
    FlutterwaveCardCheckout,
    FlutterwaveError,
    FlutterwaveSettings,
)
from lending.shared.domain.money import Money

TEST = FlutterwaveSettings("FLWSECK_TEST-abc", "customers@lendwise.example", test_mode=True)
RETURN = "https://api.example.test/v1/payments/card/return"
UGX = Money.of(10000, "UGX")
CUSTOMER = CardCustomer(name="LendWise borrower", phone="+256772123456")
LINK = "https://checkout.flutterwave.com/v3/hosted/pay/abc123"


class Provider:
    def __init__(self) -> None:
        self.calls: list[tuple[str, str, dict[str, str], Any]] = []
        self.reply: httpx.Response | None = None
        self.raise_error: Exception | None = None

    def __call__(self, request: httpx.Request) -> httpx.Response:
        assert request.headers["Authorization"] == "Bearer FLWSECK_TEST-abc"
        body = json.loads(request.content) if request.content else None
        self.calls.append((request.method, request.url.path, dict(request.url.params), body))
        if self.raise_error is not None:
            raise self.raise_error
        if self.reply is not None:
            return self.reply
        return httpx.Response(200, json={"status": "success", "data": {"link": LINK}})


def checkout() -> tuple[FlutterwaveCardCheckout, Provider]:
    provider = Provider()
    client = httpx.Client(transport=httpx.MockTransport(provider))
    return FlutterwaveCardCheckout(TEST, RETURN, client=client), provider


def verified(**data: Any) -> httpx.Response:
    return httpx.Response(200, json={"status": "success", "data": data})


def test_start_asks_for_a_card_only_hosted_page_with_our_reference() -> None:
    cards, provider = checkout()
    assert cards.start("ref-1", UGX, CUSTOMER) == LINK
    [(method, path, _, body)] = provider.calls
    assert (method, path) == ("POST", "/v3/payments")
    assert body == {
        "tx_ref": "ref-1",
        "amount": 10000,
        "currency": "UGX",
        "redirect_url": RETURN,
        "payment_options": "card",
        "customer": {
            "email": "customers@lendwise.example",
            "phone_number": "256772123456",
            "name": "LendWise borrower",
        },
        "customizations": {"title": "LendWise repayment"},
    }


def test_a_verified_borrower_email_is_used_when_given() -> None:
    cards, provider = checkout()
    cards.start("ref-1", UGX, CardCustomer("A", "+256772123456", "a@example.test"))
    assert provider.calls[0][3]["customer"]["email"] == "a@example.test"


def test_a_refusal_is_final_and_anything_unclear_is_unknown() -> None:
    cards, provider = checkout()
    provider.reply = httpx.Response(400, json={"status": "error", "message": "Invalid"})
    with pytest.raises(CheckoutRefused):
        cards.start("ref-1", UGX, CUSTOMER)
    provider.reply = httpx.Response(503, json={})
    with pytest.raises(FlutterwaveError):
        cards.start("ref-1", UGX, CUSTOMER)
    provider.reply = httpx.Response(200, json={"status": "success", "data": {}})
    with pytest.raises(FlutterwaveError, match="without a checkout link"):
        cards.start("ref-1", UGX, CUSTOMER)
    provider.reply = None
    provider.raise_error = httpx.ReadTimeout("slow")
    with pytest.raises(FlutterwaveError):
        cards.start("ref-1", UGX, CUSTOMER)


def test_status_verifies_by_reference_and_reports_the_charged_amount() -> None:
    cards, provider = checkout()
    provider.reply = verified(tx_ref="ref-1", status="successful", amount=10000, currency="UGX")
    assert cards.status("ref-1") == (AttemptStatus.SUCCEEDED, UGX)
    method, path, params, _ = provider.calls[0]
    assert (method, path, params) == (
        "GET",
        "/v3/transactions/verify_by_reference",
        {"tx_ref": "ref-1"},
    )
    provider.reply = verified(tx_ref="ref-1", status="failed", amount=10000, currency="UGX")
    assert cards.status("ref-1")[0] is AttemptStatus.FAILED
    provider.reply = verified(tx_ref="ref-1", status="pending", amount=10000, currency="UGX")
    assert cards.status("ref-1")[0] is AttemptStatus.PENDING


def test_not_found_is_pending_and_a_vague_amount_is_reported_as_none() -> None:
    cards, provider = checkout()
    provider.reply = httpx.Response(400, json={"status": "error", "message": "No transaction"})
    assert cards.status("ref-1") == (AttemptStatus.PENDING, None)
    provider.reply = verified(tx_ref="ref-1", status="successful", amount=10000.5, currency="UGX")
    assert cards.status("ref-1") == (AttemptStatus.SUCCEEDED, None)
    provider.reply = verified(tx_ref="ref-1", status="successful", currency="UGX")
    assert cards.status("ref-1") == (AttemptStatus.SUCCEEDED, None)
    provider.reply = verified(tx_ref="ref-1", status="successful", amount=10, currency="XYZ")
    assert cards.status("ref-1") == (AttemptStatus.SUCCEEDED, None)


def test_an_answer_about_another_reference_or_a_5xx_is_unknown() -> None:
    cards, provider = checkout()
    provider.reply = verified(tx_ref="ref-2", status="successful", amount=10000, currency="UGX")
    with pytest.raises(FlutterwaveError):
        cards.status("ref-1")
    provider.reply = httpx.Response(502, json={})
    with pytest.raises(FlutterwaveError):
        cards.status("ref-1")
