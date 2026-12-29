"""Notifications over HTTP and the jobs endpoint, through the development wiring (ADR 0012)."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from lending.main import _compose

PIN = "4071"
OFFICER = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "admin"}
AUDITOR = {"X-Dev-Actor-Id": "auditor-1", "X-Dev-Actor-Roles": "auditor"}
PRODUCT = {"X-Dev-Actor-Id": "pm-1", "X-Dev-Actor-Roles": "admin"}
SECRET = "test-jobs-secret-0123456789"


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[TestClient]:
    for name in ("NOTIFY_PUSH", "NOTIFY_SMS", "NOTIFY_EMAIL", "SMTP_PASSWORD"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.setenv("JOBS_SECRET", SECRET)
    app = _compose(
        engine=None,
        dev_headers=True,
        seed_fixtures=True,
        seed_demo=False,
        kyc_default="filesystem",
        fake_sms=True,
        fake_mobile_money=True,
        fake_notifications=True,
    )
    with TestClient(app) as test_client:
        yield test_client


def sign_in(client: TestClient, phone: str, referral: str | None = None) -> dict[str, str]:
    body: dict[str, str] = {"id_token": f"dev-sms:{phone}", "pin": PIN}
    if referral:
        body["referral_code"] = referral
    session = client.post("/v1/auth/phone", json=body)
    assert session.status_code == 200, session.text
    return {"Authorization": f"Bearer {session.json()['token']}"}


def run_jobs(client: TestClient) -> dict[str, object]:
    response = client.post("/internal/jobs/run", headers={"X-Jobs-Secret": SECRET})
    assert response.status_code == 200, response.text
    body: dict[str, object] = response.json()
    return body


def test_a_referral_reaches_the_inbox_after_the_jobs_run(client: TestClient) -> None:
    me = sign_in(client, "+256772123456")
    my_code = client.get("/v1/me/referrals", headers=me).json()["invite_code"]
    assert my_code and my_code.startswith("LW-")
    sign_in(client, "+256701000001", referral=my_code)
    assert client.get("/v1/me/notifications", headers=me).json()["items"] == []
    counts = run_jobs(client)
    assert counts["notified"] == 1 and counts["failed"] == []
    page = client.get("/v1/me/notifications", headers=me).json()
    [item] = page["items"]
    assert item["kind"] == "referral_joined" and item["data"]["route"] == "/account/invite"
    assert page["unread_count"] == 1 and page["next_cursor"] is None
    assert set(item) == {"id", "kind", "title", "body", "data", "created_at", "read_at"}
    assert run_jobs(client)["notified"] == 0

    assert client.post(f"/v1/me/notifications/{item['id']}/read", headers=me).status_code == 204
    assert client.get("/v1/me/notifications", headers=me).json()["unread_count"] == 0
    assert client.post("/v1/me/notifications/read-all", headers=me).status_code == 204

    friend = sign_in(client, "+256701000001")
    missing = client.post(f"/v1/me/notifications/{item['id']}/read", headers=friend)
    assert missing.status_code == 404  # someone else's notification does not exist for you
    assert client.get("/v1/me/notifications", headers=friend).json()["items"] == []

    log = client.get("/v1/notifications/log", headers=OFFICER).json()
    assert {(d["channel"], d["kind"]) for d in log["items"]} >= {("push", "referral_joined")}
    assert all(
        set(d) >= {"channel", "status", "sent_at", "borrower_id", "kind"} for d in log["items"]
    )


def test_devices_and_preferences(client: TestClient) -> None:
    me = sign_in(client, "+256772123456")
    device = {"token": "fcm-token-123", "platform": "android"}
    assert client.post("/v1/me/devices", json=device, headers=me).status_code == 204
    assert client.post("/v1/me/devices", json=device, headers=me).status_code == 204
    bad = client.post("/v1/me/devices", json={"token": "t", "platform": "nokia"}, headers=me)
    assert bad.status_code == 422
    assert client.delete("/v1/me/devices/fcm-token-123", headers=me).status_code == 204

    prefs = client.get("/v1/me/notification-preferences", headers=me).json()
    assert prefs == {"push": True, "sms": True, "email": True, "marketing": False}
    wanted = {"push": False, "sms": True, "email": False, "marketing": True}
    response = client.put("/v1/me/notification-preferences", json=wanted, headers=me)
    # `marketing` is accepted and ignored: only POST /v1/me/marketing changes it (ADR 0022).
    stored = {**wanted, "marketing": False}
    assert response.status_code == 200 and response.json() == stored
    assert client.get("/v1/me/notification-preferences", headers=me).json() == stored
    without = {"push": False, "sms": True, "email": False}
    assert client.put("/v1/me/notification-preferences", json=without, headers=me).json() == stored
    assert client.get("/v1/me", headers=me).json()["marketing_opt_in"] is False
    subscribed = client.post("/v1/me/marketing", json={"subscribed": True}, headers=me)
    assert subscribed.status_code == 200 and subscribed.json()["marketing_opt_in"] is True
    prefs = client.get("/v1/me/notification-preferences", headers=me).json()
    assert prefs["marketing"] is True
    partial = client.put("/v1/me/notification-preferences", json={"push": True}, headers=me)
    assert partial.status_code == 422


def test_borrower_routes_need_a_borrower_session(client: TestClient) -> None:
    for method, path in (
        ("get", "/v1/me/notifications"),
        ("post", "/v1/me/notifications/read-all"),
        ("get", "/v1/me/notification-preferences"),
    ):
        assert client.request(method, path).status_code == 401
        assert client.request(method, path, headers=OFFICER).status_code == 403
    assert client.post("/v1/me/devices", json={"token": "t", "platform": "web"}).status_code == 401


def test_the_staff_log_is_for_staff_roles(client: TestClient) -> None:
    assert client.get("/v1/notifications/log").status_code == 401
    assert client.get("/v1/notifications/log", headers=AUDITOR).status_code == 200
    me = sign_in(client, "+256772123456")
    assert client.get("/v1/notifications/log", headers=me).status_code == 403
    assert client.get("/v1/notifications/log?cursor=x1", headers=OFFICER).status_code == 422


def test_the_jobs_endpoint_needs_the_secret(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert client.post("/internal/jobs/run").status_code == 401
    wrong = client.post("/internal/jobs/run", headers={"X-Jobs-Secret": "nope"})
    assert wrong.status_code == 401
    counts = run_jobs(client)
    assert set(counts) >= {
        "offers_expired",
        "loans_opened",
        "payments_updated",
        "notified",
        "reminders",
        "failed",
    }
    monkeypatch.delenv("JOBS_SECRET")
    gone = client.post("/internal/jobs/run", headers={"X-Jobs-Secret": SECRET})
    assert gone.status_code == 404


def test_admins_message_customers_over_http(client: TestClient) -> None:
    me = sign_in(client, "+256772123456")
    borrower_id = client.get("/v1/me", headers=me).json()["id"]
    url = "/v1/notifications/messages"
    body = {"borrower_ids": [borrower_id], "channel": "sms", "text": "Hello from LendWise."}
    key = {"Idempotency-Key": "msg-key-0001"}
    sent = client.post(url, json=body, headers={**OFFICER, **key})
    assert sent.status_code == 201, sent.text
    assert (sent.json()["sent"], sent.json()["items"][0]["channel"]) == (1, "sms")
    again = client.post(url, json=body, headers={**OFFICER, **key}).json()
    assert again["skipped"] == [{"borrower_id": borrower_id, "reason": "already_sent"}]
    client.post("/v1/me/devices", json={"token": "fcm-1", "platform": "android"}, headers=me)
    push = {**body, "channel": "push", "title": "Hello", "text": "A push from LendWise."}
    pushed = client.post(url, json=push, headers={**OFFICER, "Idempotency-Key": "msg-key-0002"})
    assert pushed.status_code == 201 and pushed.json()["sent"] == 1, pushed.text
    promo = {**body, "purpose": "promotion"}
    promoted = client.post(url, json=promo, headers={**OFFICER, "Idempotency-Key": "msg-key-0004"})
    assert promoted.json()["skipped"][0]["reason"] == "no_marketing_consent"
    log = client.get("/v1/notifications/log?kind=staff_message", headers=AUDITOR).json()["items"]
    assert [(d["channel"], d["detail"]) for d in log] == [
        ("push", "Hello\nA push from LendWise."),
        ("sms", "Hello from LendWise."),
    ]
    other = {"Idempotency-Key": "msg-key-0003"}
    assert client.post(url, json=body, headers={**AUDITOR, **other}).status_code == 403
    assert client.post(url, json=body, headers=OFFICER).status_code == 422
    fax = {**body, "channel": "fax"}
    assert client.post(url, json=fax, headers={**OFFICER, **other}).status_code == 422
