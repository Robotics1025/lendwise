"""Flutterwave adapter against a mock HTTP transport (no network, no real keys)."""

from __future__ import annotations

import json
import logging
from typing import Any

import httpx
import pytest

from lending.servicing.domain.loan import AttemptStatus
from lending.servicing.infrastructure.flutterwave import (
    FlutterwaveError,
    FlutterwaveMobileMoney,
    FlutterwaveSettings,
    charge_status,
    transfer_status,
)
from lending.shared.domain.mobile_money import network_for
from lending.shared.domain.money import Money

TEST = FlutterwaveSettings("FLWSECK_TEST-abc", "customers@lendwise.example", test_mode=True)
UGX = Money.of(95000, "UGX")


class Provider:
    def __init__(self) -> None:
        self.calls: list[tuple[str, str, dict[str, str], Any]] = []
        self.transfers: dict[str, str] = {}
        self.charges: dict[str, str] = {}
        self.reply: tuple[int, dict[str, Any]] | None = None

    def __call__(self, request: httpx.Request) -> httpx.Response:
        assert request.headers["Authorization"] == "Bearer FLWSECK_TEST-abc"
        body = json.loads(request.content) if request.content else None
        params = dict(request.url.params)
        self.calls.append((request.method, request.url.path, params, body))
        if self.reply is not None:
            return httpx.Response(self.reply[0], json=self.reply[1])
        path = request.url.path
        if request.method == "POST" and path.endswith("/transfers"):
            self.transfers[body["reference"]] = "NEW"
            return httpx.Response(200, json={"status": "success", "data": {"status": "NEW"}})
        if request.method == "POST" and path.endswith("/charges"):
            return httpx.Response(200, json={"status": "success", "message": "Charge initiated"})
        if path.endswith("/transfers"):
            status = self.transfers.get(params["reference"])
            data = [] if status is None else [{"status": status}]
            return httpx.Response(200, json={"status": "success", "data": data})
        status = self.charges.get(params["tx_ref"])
        if status is None:
            return httpx.Response(400, json={"status": "error", "message": "No transaction"})
        return httpx.Response(200, json={"status": "success", "data": {"status": status}})


def adapter() -> tuple[FlutterwaveMobileMoney, Provider]:
    provider = Provider()
    return (
        FlutterwaveMobileMoney(TEST, client=httpx.Client(transport=httpx.MockTransport(provider))),
        provider,
    )


def test_payout_is_a_uganda_mobile_money_transfer_with_our_reference() -> None:
    money, provider = adapter()
    assert money.send("ref-1", "+256772123456", UGX) is AttemptStatus.PENDING
    method, path, _, body = provider.calls[0]
    assert (method, path) == ("POST", "/v3/transfers")
    assert body["account_bank"] == "MPS" and body["account_number"] == "256772123456"
    assert body["reference"] == "ref-1" and body["amount"] == 95000 and body["currency"] == "UGX"


def test_payout_status_and_a_never_seen_reference() -> None:
    money, provider = adapter()
    money.send("ref-1", "+256772123456", UGX)
    provider.transfers["ref-1"] = "SUCCESSFUL"
    assert money.status("ref-1", "payout") is AttemptStatus.SUCCEEDED
    assert money.status("never", "payout") is None


def test_repayment_is_a_charge_on_the_right_network() -> None:
    money, provider = adapter()
    money.collect("ref-2", "+256701000123", Money.of(1000, "UGX"))
    _, path, params, body = provider.calls[0]
    assert path == "/v3/charges" and params == {"type": "mobile_money_uganda"}
    assert body["network"] == "AIRTEL" and body["tx_ref"] == "ref-2"
    assert body["email"] == "customers@lendwise.example"


def test_an_unapproved_charge_is_still_pending_not_unseen() -> None:
    money, provider = adapter()
    money.collect("ref-3", "+256772123456", Money.of(1000, "UGX"))
    assert money.status("ref-3", "repayment") is AttemptStatus.PENDING
    provider.charges["ref-3"] = "successful"
    assert money.status("ref-3", "repayment") is AttemptStatus.SUCCEEDED


def test_a_refused_request_fails_and_server_errors_are_unknown() -> None:
    money, provider = adapter()
    provider.reply = (400, {"status": "error", "message": "Please enable IP Whitelisting"})
    assert money.send("ref-4", "+256772123456", UGX) is AttemptStatus.FAILED
    provider.reply = (502, {})
    with pytest.raises(FlutterwaveError):
        money.send("ref-5", "+256772123456", UGX)
    provider.reply = (401, {})
    with pytest.raises(FlutterwaveError):
        money.status("ref-5", "payout")


def test_a_timeout_is_unknown() -> None:
    def boom(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("slow", request=request)

    money = FlutterwaveMobileMoney(TEST, client=httpx.Client(transport=httpx.MockTransport(boom)))
    with pytest.raises(FlutterwaveError):
        money.status("x", "payout")


def test_numbers_flutterwave_cannot_serve_fail_without_a_call() -> None:
    money, provider = adapter()
    assert money.send("ref-6", "+254712345678", UGX) is AttemptStatus.FAILED
    assert provider.calls == []


def test_a_live_key_cannot_run_in_test_mode() -> None:
    with pytest.raises(ValueError):
        FlutterwaveSettings("FLWSECK-live", "x@example.com", test_mode=True)


@pytest.mark.parametrize(
    ("msisdn", "network"),
    [
        ("+256772123456", "MTN"),
        ("+256701000123", "AIRTEL"),
        ("+256751000123", "AIRTEL"),
        ("+256392000123", "MTN"),
        ("+256712000123", None),
        ("0772123456", None),
    ],
)
def test_networks(msisdn: str, network: str | None) -> None:
    assert network_for(msisdn) == network


def test_status_words() -> None:
    assert transfer_status("FAILED") is AttemptStatus.FAILED
    assert transfer_status("weird") is AttemptStatus.UNKNOWN
    assert charge_status("pending") is AttemptStatus.PENDING


def test_refused_send_and_collect_log_safe_error_message(
    caplog: pytest.LogCaptureFixture,
) -> None:
    money, provider = adapter()
    provider.reply = (
        400,
        {"status": "error", "message": "Please enable IP Whitelisting for 256772123456"},
    )
    with caplog.at_level(logging.WARNING, logger="lending.servicing.infrastructure.flutterwave"):
        assert money.send("ref-log-1", "+256772123456", UGX) is AttemptStatus.FAILED
        assert money.collect("ref-log-2", "+256772123456", UGX) is AttemptStatus.FAILED

    assert len(caplog.records) == 2
    send_log, collect_log = caplog.records[0].getMessage(), caplog.records[1].getMessage()
    for line, path, ref in (
        (send_log, "/transfers", "ref-log-1"),
        (collect_log, "/charges", "ref-log-2"),
    ):
        assert path in line and ref in line and "400" in line
        assert "Please enable IP Whitelisting" in line
        assert "[phone]" in line
        assert "256772123456" not in line
        assert TEST.secret_key not in line


def test_refused_non_json_response_logs_http_status_fallback(
    caplog: pytest.LogCaptureFixture,
) -> None:
    def plain_400(request: httpx.Request) -> httpx.Response:
        return httpx.Response(400, text="Bad Gateway HTML")

    money = FlutterwaveMobileMoney(
        TEST, client=httpx.Client(transport=httpx.MockTransport(plain_400))
    )
    with caplog.at_level(logging.WARNING, logger="lending.servicing.infrastructure.flutterwave"):
        assert money.send("ref-nonjson", "+256772123456", UGX) is AttemptStatus.FAILED

    assert len(caplog.records) == 1
    line = caplog.records[0].getMessage()
    assert "ref-nonjson" in line and "HTTP 400" in line
    assert TEST.secret_key not in line
