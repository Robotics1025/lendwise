"""Africa's Talking SMS adapter, against a fake HTTP transport (no network)."""

from __future__ import annotations

from urllib.parse import parse_qs

import httpx
import pytest

from lending.notifications.infrastructure.africastalking import (
    LIVE_URL,
    SANDBOX_URL,
    AfricasTalkingError,
    AfricasTalkingSettings,
    AfricasTalkingSms,
)


def sender(handler, *, username: str = "sandbox"):
    settings = AfricasTalkingSettings(username=username, api_key="test-key")
    return AfricasTalkingSms(settings, httpx.Client(transport=httpx.MockTransport(handler)))


def ok(status: str = "Success", code: int = 101) -> httpx.Response:
    return httpx.Response(
        201,
        json={"SMSMessageData": {"Recipients": [{"status": status, "statusCode": code}]}},
    )


def test_sandbox_username_uses_the_sandbox_and_sends_the_form() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return ok()

    sender(handler).send("+256772123456", "Your loan is on the way.")

    [request] = seen
    assert str(request.url) == SANDBOX_URL
    assert request.headers["apiKey"] == "test-key"
    assert request.headers["Accept"] == "application/json"
    form = parse_qs(request.content.decode())
    assert form == {
        "username": ["sandbox"],
        "to": ["+256772123456"],
        "message": ["Your loan is on the way."],
    }


def test_live_username_uses_the_live_endpoint_without_a_sender_id() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return ok()

    sender(handler, username="lendwise").send("+256772123456", "Hi")

    assert str(seen[0].url) == LIVE_URL
    form = parse_qs(seen[0].content.decode())
    assert "from" not in form
    assert form == {
        "username": ["lendwise"],
        "to": ["+256772123456"],
        "message": ["Hi"],
    }


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(401, text="The supplied authentication is invalid"),
        httpx.Response(500, text="oops"),
        ok(status="InvalidPhoneNumber", code=403),
        httpx.Response(201, json={"SMSMessageData": {"Recipients": []}}),
    ],
)
def test_anything_but_an_accepted_message_raises(response: httpx.Response) -> None:
    with pytest.raises(AfricasTalkingError):
        sender(lambda _: response).send("+256772123456", "Hi")


def test_a_network_error_raises_without_leaking_the_key() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down", request=request)

    with pytest.raises(AfricasTalkingError) as error:
        sender(handler).send("+256772123456", "Hi")
    assert "test-key" not in str(error.value)
