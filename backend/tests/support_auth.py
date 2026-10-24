"""Sign a borrower up and in through the real HTTP API (dev app console mailer)."""

from __future__ import annotations

import re

import pytest
from fastapi.testclient import TestClient

PASSWORD = "correct horse battery"
LINK = re.compile(r"/verify-email\?token=([A-Za-z0-9_-]+)")


def sign_up_and_in(
    client: TestClient, caplog: pytest.LogCaptureFixture, email: str = "amina@example.com"
) -> dict[str, str]:
    """Bearer headers for a new verified borrower, using the logged verification link."""
    caplog.clear()
    with caplog.at_level("WARNING", logger="lending.identity.mail"):
        assert (
            client.post("/v1/auth/signup", json={"email": email, "password": PASSWORD}).status_code
            == 202
        )
    [token] = LINK.findall(caplog.text)
    session = client.post("/v1/auth/verify-email", json={"token": token})
    assert session.status_code == 200, session.text
    return {"Authorization": f"Bearer {session.json()['token']}"}
