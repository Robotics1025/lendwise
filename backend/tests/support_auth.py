"""Sign a borrower up and in through the real HTTP API (dev app console mailer)."""

from __future__ import annotations

import re

import pytest
from fastapi.testclient import TestClient

PASSWORD = "correct horse battery"
CODE = re.compile(r"verification code is ([0-9]{6})")


def sign_up_and_in(
    client: TestClient, caplog: pytest.LogCaptureFixture, email: str = "amina@example.com"
) -> dict[str, str]:
    """Bearer headers for a new borrower: email, the logged 6-digit code, then a password."""
    caplog.clear()
    with caplog.at_level("WARNING", logger="lending.identity.mail"):
        assert client.post("/v1/auth/signup", json={"email": email}).status_code == 202
    [code] = CODE.findall(caplog.text)
    session = client.post("/v1/auth/verify-email-code", json={"email": email, "code": code})
    assert session.status_code == 200, session.text
    headers = {"Authorization": f"Bearer {session.json()['token']}"}
    assert (
        client.post("/v1/me/password", json={"password": PASSWORD}, headers=headers).status_code
        == 200
    )
    return headers
