"""Assistant HTTP integration tests."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from lending.main import _compose

MESSAGES = "/v1/me/assistant/messages"
CONVERSATIONS = "/v1/me/assistant/conversations"


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[TestClient]:
    for name in ("NOTIFY_PUSH", "NOTIFY_SMS", "NOTIFY_EMAIL", "SMTP_PASSWORD"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    monkeypatch.setenv("LENDING_ENV", "development")
    app = _compose(
        engine=None,
        dev_headers=True,
        seed_fixtures=False,
        seed_demo=False,
        kyc_default="filesystem",
        fake_sms=True,
        fake_mobile_money=True,
        fake_notifications=True,
    )
    with TestClient(app) as test_client:
        yield test_client


def _borrower(client: TestClient, phone: str = "+256701000021") -> dict[str, str]:
    session = client.post("/v1/auth/phone", json={"id_token": f"dev-sms:{phone}", "pin": "4071"})
    assert session.status_code == 200, session.text
    return {"Authorization": f"Bearer {session.json()['token']}"}


def test_greeting_endpoint(client: TestClient) -> None:
    headers = _borrower(client)
    res = client.post(MESSAGES, json={"conversation_id": None, "text": ""}, headers=headers)
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["conversation_id"].startswith("c-")
    assert "reply" in data
    assert "help" in data["reply"]["text"].lower()
    assert len(data["reply"]["actions"]) > 0


def test_send_and_get_conversation(client: TestClient) -> None:
    headers = _borrower(client)

    # 1. Ask a question
    post_res = client.post(
        MESSAGES,
        json={"conversation_id": None, "text": "How do I repay my loan?"},
        headers=headers,
    )
    assert post_res.status_code == 200, post_res.text
    post_data = post_res.json()
    conv_id = post_data["conversation_id"]
    assert conv_id.startswith("c-")
    assert post_data["reply"]["text"]
    assert any("repay" in s["slug"] for s in post_data["reply"]["sources"])

    # 2. Fetch history
    get_res = client.get(f"{CONVERSATIONS}/{conv_id}", headers=headers)
    assert get_res.status_code == 200, get_res.text
    history = get_res.json()["messages"]
    assert len(history) == 2
    assert history[0]["role"] == "borrower"
    assert history[0]["text"] == "How do I repay my loan?"
    assert history[1]["role"] == "assistant"


def test_unauthorized_requires_borrower(client: TestClient) -> None:
    res = client.post(MESSAGES, json={"conversation_id": None, "text": "hello"})
    assert res.status_code == 401
