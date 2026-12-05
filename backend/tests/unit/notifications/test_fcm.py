"""FCM HTTP v1 push adapter against a mocked Google (no network, a throwaway key)."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from lending.notifications.application.ports import PushStatus
from lending.notifications.infrastructure.fcm import (
    FCM_SCOPE,
    FcmPushSender,
    ServiceAccount,
    load_service_account,
)

NOW = datetime(2026, 11, 11, 9, 0, tzinfo=UTC)
TOKEN_URI = "https://oauth2.example.test/token"


def _key() -> rsa.RSAPrivateKey:
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


KEY = _key()
PEM = KEY.private_bytes(
    serialization.Encoding.PEM,
    serialization.PrivateFormat.PKCS8,
    serialization.NoEncryption(),
).decode()
ACCOUNT = ServiceAccount(
    project_id="test-project",
    client_email="push@test-project.iam.example.test",
    private_key=PEM,
    token_uri=TOKEN_URI,
)


class Google:
    def __init__(self) -> None:
        self.token_requests = 0
        self.sends: list[dict[str, object]] = []
        self.reply: tuple[int, dict[str, object]] = (200, {"name": "projects/x/messages/1"})

    def handler(self, request: httpx.Request) -> httpx.Response:
        if str(request.url) == TOKEN_URI:
            self.token_requests += 1
            form = parse_qs(request.content.decode())
            assert form["grant_type"] == ["urn:ietf:params:oauth:grant-type:jwt-bearer"]
            claims = jwt.decode(
                form["assertion"][0],
                KEY.public_key(),
                algorithms=["RS256"],
                audience=TOKEN_URI,
                options={"verify_exp": False, "verify_iat": False},
            )
            assert claims["iss"] == ACCOUNT.client_email and claims["scope"] == FCM_SCOPE
            return httpx.Response(200, json={"access_token": "ya29.test", "expires_in": 3600})
        assert request.url.path == "/v1/projects/test-project/messages:send"
        assert request.headers["Authorization"] == "Bearer ya29.test"
        self.sends.append(json.loads(request.content))
        status, body = self.reply
        return httpx.Response(status, json=body)


@pytest.fixture
def google() -> Google:
    return Google()


def sender(google: Google, now: list[datetime] | None = None) -> FcmPushSender:
    clock = now or [NOW]
    return FcmPushSender(
        ACCOUNT,
        client=httpx.Client(transport=httpx.MockTransport(google.handler)),
        now=lambda: clock[0],
    )


def test_a_push_is_sent_with_title_body_and_string_data(google: Google) -> None:
    result = sender(google).send("device-1", "Money sent", "We sent UGX 95,000.", {"route": "/x"})
    assert result.status is PushStatus.SENT
    [sent] = google.sends
    message = sent["message"]
    assert isinstance(message, dict)
    assert message["token"] == "device-1"
    assert message["notification"] == {"title": "Money sent", "body": "We sent UGX 95,000."}
    assert message["data"] == {"route": "/x"}


def test_the_access_token_is_cached_until_it_nearly_expires(google: Google) -> None:
    clock = [NOW]
    push = sender(google, clock)
    push.send("d", "t", "b", {})
    push.send("d", "t", "b", {})
    assert google.token_requests == 1
    clock[0] = NOW + timedelta(minutes=59, seconds=30)
    push.send("d", "t", "b", {})
    assert google.token_requests == 2


def test_an_unregistered_token_is_reported_invalid(google: Google) -> None:
    google.reply = (
        404,
        {
            "error": {
                "status": "NOT_FOUND",
                "message": "Requested entity was not found.",
                "details": [{"errorCode": "UNREGISTERED"}],
            }
        },
    )
    assert sender(google).send("gone", "t", "b", {}).status is PushStatus.TOKEN_INVALID


def test_a_malformed_token_is_reported_invalid(google: Google) -> None:
    google.reply = (
        400,
        {
            "error": {
                "status": "INVALID_ARGUMENT",
                "message": "The registration token is not a valid FCM registration token",
                "details": [{"errorCode": "INVALID_ARGUMENT"}],
            }
        },
    )
    assert sender(google).send("bad", "t", "b", {}).status is PushStatus.TOKEN_INVALID


def test_server_errors_and_timeouts_fail_without_raising(google: Google) -> None:
    google.reply = (503, {"error": {"status": "UNAVAILABLE", "message": "try later"}})
    result = sender(google).send("d", "t", "b", {})
    assert result.status is PushStatus.FAILED and "503" in result.detail

    def timeout(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("slow", request=request)

    push = FcmPushSender(
        ACCOUNT, client=httpx.Client(transport=httpx.MockTransport(timeout)), now=lambda: NOW
    )
    assert push.send("d", "t", "b", {}).status is PushStatus.FAILED


def test_service_account_from_json_or_file(tmp_path: object) -> None:
    raw = json.dumps(
        {
            "type": "service_account",
            "project_id": "p",
            "client_email": "e@p.example.test",
            "private_key": PEM,
            "token_uri": TOKEN_URI,
        }
    )
    account = load_service_account(json_text=raw, path=None)
    assert account.project_id == "p" and account.token_uri == TOKEN_URI
    from pathlib import Path

    assert isinstance(tmp_path, Path)
    file = tmp_path / "sa.json"
    file.write_text(raw)
    assert load_service_account(json_text=None, path=str(file)) == account
    with pytest.raises(ValueError):
        load_service_account(json_text="{}", path=None)
