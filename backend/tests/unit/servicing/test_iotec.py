"""ioTec Pay adapter against a mock HTTP transport (no network, no real credentials)."""

from __future__ import annotations

import json
from typing import Any

import httpx
import pytest

from lending.servicing.domain.loan import AttemptStatus
from lending.servicing.infrastructure.iotec import (
    IotecError,
    IotecMobileMoney,
    IotecSettings,
    local_number,
    map_status,
)
from lending.shared.domain.money import Money

SANDBOX = IotecSettings("client-x", "secret-x", "wallet-1", sandbox=True)
LIVE = IotecSettings("client-x", "secret-x", "wallet-1", sandbox=False)


class Provider:
    """Records requests and answers like ioTec does."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, str, Any]] = []
        self.tokens = 0
        self.known: dict[str, dict[str, Any]] = {}
        self.reply: tuple[int, dict[str, Any]] | None = None

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if request.url.path == "/connect/token":
            self.tokens += 1
            assert b"client_secret=secret-x" in request.content
            return httpx.Response(200, json={"access_token": f"t{self.tokens}", "expires_in": 300})
        body = json.loads(request.content) if request.content else None
        self.calls.append((request.method, request.url.path, body))
        if self.reply is not None:
            return httpx.Response(self.reply[0], json=self.reply[1])
        if request.method == "POST":
            self.known[body["externalId"]] = {"status": "Pending"}
            return httpx.Response(200, json={"id": "x", "status": "Pending"})
        ref = request.url.path.rsplit("/", 1)[-1]
        if ref in self.known:
            return httpx.Response(200, json=self.known[ref])
        return httpx.Response(404)


def adapter(settings: IotecSettings = SANDBOX) -> tuple[IotecMobileMoney, Provider]:
    provider = Provider()
    client = httpx.Client(transport=httpx.MockTransport(provider))
    return IotecMobileMoney(settings, client=client, clock=lambda: 0.0), provider


def test_sandbox_payout_uses_test_money_and_the_test_number() -> None:
    money, provider = adapter()
    assert money.send("ref-1", "+256772123456", Money.of(95000, "UGX")) is AttemptStatus.PENDING
    method, path, body = provider.calls[0]
    assert (method, path) == ("POST", "/api/disbursements/disburse")
    assert body["currency"] == "ITX" and body["payee"] == "0111777771"
    assert body["externalId"] == "ref-1" and body["amount"] == 95000
    assert body["walletId"] == "wallet-1"


def test_live_payout_goes_to_the_borrower_in_shillings() -> None:
    money, provider = adapter(LIVE)
    money.send("ref-1", "+256772123456", Money.of(95000, "UGX"))
    body = provider.calls[0][2]
    assert body["currency"] == "UGX" and body["payee"] == "0772123456"


def test_collection_asks_the_payer() -> None:
    money, provider = adapter(LIVE)
    money.collect("ref-2", "+256772123456", Money.of(1000, "UGX"))
    _, path, body = provider.calls[0]
    assert path == "/api/collections/collect" and body["payer"] == "0772123456"


def test_status_finds_either_kind_and_none_when_never_seen() -> None:
    money, provider = adapter()
    money.collect("ref-3", "+256772123456", Money.of(1000, "UGX"))
    provider.known["ref-3"] = {"status": "Success"}
    assert money.status("ref-3", "repayment") is AttemptStatus.SUCCEEDED
    assert money.status("never-sent", "repayment") is None


def test_a_refused_request_is_a_failure_but_server_errors_are_unknown() -> None:
    money, provider = adapter()
    provider.reply = (400, {"message": "bad payee"})
    assert money.send("ref-4", "+256772123456", Money.of(1, "UGX")) is AttemptStatus.FAILED
    provider.reply = (500, {})
    with pytest.raises(IotecError):
        money.send("ref-5", "+256772123456", Money.of(1, "UGX"))


def test_a_timeout_is_unknown_not_failed() -> None:
    def boom(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    money = IotecMobileMoney(SANDBOX, client=httpx.Client(transport=httpx.MockTransport(boom)))
    with pytest.raises(IotecError):
        money.status("ref-6")


def test_the_token_is_reused_until_it_expires() -> None:
    now = [0.0]
    provider = Provider()
    client = httpx.Client(transport=httpx.MockTransport(provider))
    money = IotecMobileMoney(SANDBOX, client=client, clock=lambda: now[0])
    money.status("a")
    money.status("b")
    assert provider.tokens == 1
    now[0] = 400.0
    money.status("c")
    assert provider.tokens == 2


def test_bad_credentials_raise() -> None:
    def refuse(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"error": "unauthorized_client"})

    money = IotecMobileMoney(SANDBOX, client=httpx.Client(transport=httpx.MockTransport(refuse)))
    with pytest.raises(IotecError):
        money.status("x")


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Success", AttemptStatus.SUCCEEDED),
        ("Failed", AttemptStatus.FAILED),
        ("RolledBack", AttemptStatus.FAILED),
        ("SentToVendor", AttemptStatus.PENDING),
        ("AwaitingApproval", AttemptStatus.PENDING),
        ("Weird", AttemptStatus.UNKNOWN),
        (None, AttemptStatus.UNKNOWN),
    ],
)
def test_status_mapping(raw: object, expected: AttemptStatus) -> None:
    assert map_status(raw) is expected


def test_numbers_are_sent_in_local_form() -> None:
    assert local_number("+256772123456") == "0772123456"
    assert local_number("256772123456") == "0772123456"
