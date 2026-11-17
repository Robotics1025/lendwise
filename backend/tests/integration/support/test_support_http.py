"""Support tickets over HTTP through the full development wiring (fake SMS sign-in)."""

from __future__ import annotations

import re
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.main import _compose
from lending.support.domain.ticket import ACKNOWLEDGEMENT

OPS = {"X-Dev-Actor-Id": "ops-1", "X-Dev-Actor-Roles": "operations"}
OFFICER = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "loan_officer"}
MANAGER = {"X-Dev-Actor-Id": "manager-1", "X-Dev-Actor-Roles": "credit_manager"}
AUDITOR = {"X-Dev-Actor-Id": "auditor-1", "X-Dev-Actor-Roles": "auditor"}
PRODUCT = {"X-Dev-Actor-Id": "pm-1", "X-Dev-Actor-Roles": "product_manager"}
SECRET = "test-jobs-secret-0123456789"
TICKETS = "/v1/me/support/tickets"
STAFF = "/v1/support/tickets"
_KEYS = iter(range(1, 100_000))


def keyed(headers: dict[str, str]) -> dict[str, str]:
    """`headers` with a fresh Idempotency-Key (required on messages and status)."""
    return {**headers, "Idempotency-Key": f"support-test-{next(_KEYS):06d}"}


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
        seed_fixtures=False,
        seed_demo=False,
        kyc_default="filesystem",
        fake_sms=True,
        fake_mobile_money=True,
        fake_notifications=True,
    )
    with TestClient(app) as test_client:
        yield test_client


def _borrower(client: TestClient, phone: str = "+256701000019") -> dict[str, str]:
    session = client.post("/v1/auth/phone", json={"id_token": f"dev-sms:{phone}", "pin": "4071"})
    assert session.status_code == 200, session.text
    return {"Authorization": f"Bearer {session.json()['token']}"}


def _open(client: TestClient, me: dict[str, str], subject: str = "Payout late") -> dict[str, Any]:
    response = client.post(
        TICKETS,
        json={"category": "payout", "subject": subject, "message": "Where is my money?"},
        headers=me,
    )
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


def test_a_borrower_opens_lists_and_reads_a_ticket(client: TestClient) -> None:
    me = _borrower(client)
    ticket = _open(client, me)
    assert set(ticket) == {
        "id",
        "reference",
        "category",
        "subject",
        "status",
        "created_at",
        "updated_at",
        "last_message",
        "unread_count",
    }
    assert re.fullmatch(r"LW-[A-Z0-9]{6}", ticket["reference"])
    assert (ticket["status"], ticket["unread_count"]) == ("open", 0)
    assert ticket["last_message"]["author"] == "system"
    assert set(ticket["last_message"]) == {"author", "body", "created_at"}
    listed = client.get(TICKETS, headers=me)
    assert listed.status_code == 200
    assert listed.headers["Cache-Control"] == "no-store"
    assert listed.json() == {"items": [ticket]}
    detail = client.get(f"{TICKETS}/{ticket['id']}", headers=me).json()
    assert [(m["author"], m["author_name"], m["body"]) for m in detail["messages"]] == [
        ("borrower", None, "Where is my money?"),
        ("system", None, ACKNOWLEDGEMENT),
    ]
    assert set(detail["messages"][0]) == {"id", "author", "author_name", "body", "created_at"}
    assert "borrower_id" not in detail


def test_a_staff_reply_is_unread_then_read_and_notifies_the_borrower(client: TestClient) -> None:
    me = _borrower(client)
    ticket = _open(client, me)
    reply = client.post(
        f"{STAFF}/{ticket['id']}/messages", json={"body": "We are on it."}, headers=keyed(OPS)
    )
    assert reply.status_code == 201, reply.text
    assert (reply.json()["author"], reply.json()["author_name"]) == ("staff", "LendWise support")
    [listed] = client.get(TICKETS, headers=me).json()["items"]
    assert (listed["status"], listed["unread_count"]) == ("answered", 1)
    assert client.get(f"{TICKETS}/{ticket['id']}", headers=me).json()["unread_count"] == 0
    assert client.get(TICKETS, headers=me).json()["items"][0]["unread_count"] == 0

    jobs = client.post("/internal/jobs/run", headers={"X-Jobs-Secret": SECRET})
    assert jobs.status_code == 200, jobs.text
    [note] = client.get("/v1/me/notifications", headers=me).json()["items"]
    assert (note["kind"], note["title"], note["body"]) == (
        "support_reply",
        "LendWise support replied",
        "We are on it.",
    )
    assert note["data"]["route"] == f"/support/tickets/{ticket['id']}"


def test_borrower_messages_reopen_and_closed_tickets_refuse_messages(client: TestClient) -> None:
    me = _borrower(client)
    ticket = _open(client, me)
    client.post(f"{STAFF}/{ticket['id']}/messages", json={"body": "Done"}, headers=keyed(MANAGER))
    message = client.post(
        f"{TICKETS}/{ticket['id']}/messages", json={"body": " Not yet "}, headers=keyed(me)
    )
    assert message.status_code == 201
    assert (message.json()["author"], message.json()["body"]) == ("borrower", "Not yet")
    assert client.get(TICKETS, headers=me).json()["items"][0]["status"] == "open"
    closed = client.post(f"{TICKETS}/{ticket['id']}/close", headers=me)
    assert closed.status_code == 200 and closed.json()["status"] == "closed"
    again = client.post(
        f"{TICKETS}/{ticket['id']}/messages", json={"body": "Hi"}, headers=keyed(me)
    )
    assert again.status_code == 409 and again.json()["error"] == "support_ticket_closed"


def test_a_fourth_open_ticket_is_409(client: TestClient) -> None:
    me = _borrower(client)
    for n in range(3):
        _open(client, me, f"Question {n}")
    fourth = client.post(
        TICKETS, json={"category": "other", "subject": "One more", "message": "Hi"}, headers=me
    )
    assert fourth.status_code == 409
    assert fourth.json()["error"] == "support_ticket_limit"


def test_an_idempotency_key_replays_the_new_ticket(client: TestClient) -> None:
    me = {**_borrower(client), "Idempotency-Key": "support-key-0001"}
    body = {"category": "loan", "subject": "Hello", "message": "Hi"}
    first = client.post(TICKETS, json=body, headers=me)
    replay = client.post(TICKETS, json=body, headers=me)
    assert first.status_code == replay.status_code == 201
    assert replay.json() == first.json()
    other = client.post(TICKETS, json={**body, "message": "Other"}, headers=me)
    assert other.status_code == 409 and other.json()["error"] == "idempotency_conflict"


def test_bodies_are_validated(client: TestClient) -> None:
    me = _borrower(client)
    for body in (
        {"category": "complaint", "subject": "Hello", "message": "Hi"},
        {"category": "loan", "subject": "Hi", "message": "Hi"},
        {"category": "loan", "subject": "x" * 81, "message": "Hi"},
        {"category": "loan", "subject": "Hello", "message": "   "},
        {"category": "loan", "subject": "Hello", "message": "x" * 2001},
        {"category": "loan", "subject": "Hello", "message": "Hi", "extra": 1},
    ):
        assert client.post(TICKETS, json=body, headers=me).status_code == 422, body
    ticket = _open(client, me)
    empty = client.post(f"{TICKETS}/{ticket['id']}/messages", json={"body": ""}, headers=keyed(me))
    assert empty.status_code == 422
    status = client.post(
        f"{STAFF}/{ticket['id']}/status", json={"status": "gone"}, headers=keyed(OPS)
    )
    assert status.status_code == 422


def test_hidden_characters_are_a_422_not_a_500(client: TestClient) -> None:
    """NUL and other control or format characters never reach the database (ADR 0022)."""
    me = _borrower(client)
    for body in (
        {"category": "loan", "subject": "Hel\u0000lo", "message": "Hi"},
        {"category": "loan", "subject": "Hello", "message": "Hi\u0000"},
        {"category": "loan", "subject": "Hello\u202e", "message": "Hi"},
    ):
        response = client.post(TICKETS, json=body, headers=me)
        assert response.status_code == 422, response.text
        assert response.json()["fields"][0]["field"] in ("subject", "message")
    ticket = _open(client, me)
    nul = client.post(
        f"{TICKETS}/{ticket['id']}/messages", json={"body": "a\u0000"}, headers=keyed(me)
    )
    assert nul.status_code == 422
    kept = client.post(
        f"{TICKETS}/{ticket['id']}/messages",
        json={"body": "line one\r\nline two"},
        headers=keyed(me),
    )
    assert kept.status_code == 201, kept.text
    assert kept.json()["body"] == "line one\nline two"


def test_other_borrowers_and_unknown_ids_get_404(client: TestClient) -> None:
    me = _borrower(client)
    other = _borrower(client, "+256701000020")
    ticket = _open(client, me)
    assert client.get(f"{TICKETS}/{ticket['id']}", headers=other).status_code == 404
    assert (
        client.post(f"{TICKETS}/{ticket['id']}/messages", json={"body": "x"}, headers=keyed(other))
    ).status_code == 404
    assert client.post(f"{TICKETS}/{ticket['id']}/close", headers=other).status_code == 404
    assert client.get(f"{TICKETS}/nope", headers=me).status_code == 404
    assert client.get(TICKETS, headers=other).json() == {"items": []}


def test_staff_list_read_and_change_status(client: TestClient) -> None:
    me = _borrower(client)
    first = _open(client, me, "First")
    second = _open(client, me, "Second")
    page = client.get(STAFF, params={"limit": 1}, headers=OFFICER)
    assert page.status_code == 200, page.text
    body = page.json()
    assert [t["id"] for t in body["items"]] == [second["id"]]
    assert body["items"][0]["borrower_id"] and body["next_cursor"]
    rest = client.get(STAFF, params={"limit": 1, "cursor": body["next_cursor"]}, headers=OFFICER)
    assert [t["id"] for t in rest.json()["items"]] == [first["id"]]
    assert client.get(STAFF, params={"cursor": "bad"}, headers=OFFICER).status_code == 422

    detail = client.get(f"{STAFF}/{first['id']}", headers=OPS).json()
    assert detail["borrower_id"] == body["items"][0]["borrower_id"]
    assert len(detail["messages"]) == 2 and detail["staff_unread_count"] == 0

    changed = client.post(
        f"{STAFF}/{first['id']}/status", json={"status": "closed"}, headers=keyed(OPS)
    )
    assert changed.status_code == 200 and changed.json()["status"] == "closed"
    closed = client.get(STAFF, params={"status": "closed"}, headers=AUDITOR).json()["items"]
    assert [t["id"] for t in closed] == [first["id"]]


def test_permissions(client: TestClient) -> None:
    me = _borrower(client)
    ticket = _open(client, me)
    url = f"{STAFF}/{ticket['id']}"
    assert client.get(STAFF, headers=AUDITOR).status_code == 200
    assert client.get(url, headers=AUDITOR).status_code == 200
    assert (
        client.post(f"{url}/messages", json={"body": "x"}, headers=keyed(AUDITOR)).status_code
        == 403
    )
    assert (
        client.post(f"{url}/status", json={"status": "closed"}, headers=keyed(AUDITOR)).status_code
        == 403
    )
    assert client.get(STAFF, headers=PRODUCT).status_code == 403
    assert client.get(STAFF, headers=me).status_code == 403
    assert client.get(TICKETS, headers=OPS).status_code == 403
    assert client.get(TICKETS).status_code == 401
    assert client.get(STAFF).status_code == 401


def test_messages_replies_and_status_need_a_key_and_replay_with_it(client: TestClient) -> None:
    me = _borrower(client)
    ticket = _open(client, me)
    mine = f"{TICKETS}/{ticket['id']}/messages"
    staff = f"{STAFF}/{ticket['id']}"

    assert client.post(mine, json={"body": "Hi"}, headers=me).status_code == 422
    assert client.post(f"{staff}/messages", json={"body": "Hi"}, headers=OPS).status_code == 422
    assert client.post(f"{staff}/status", json={"status": "closed"}, headers=OPS).status_code == 422

    borrower_key = {**me, "Idempotency-Key": "support-msg-0001"}
    first = client.post(mine, json={"body": "Any news?"}, headers=borrower_key)
    again = client.post(mine, json={"body": "Any news?"}, headers=borrower_key)
    assert first.status_code == again.status_code == 201 and again.json() == first.json()
    staff_key = {**OPS, "Idempotency-Key": "support-reply-0001"}
    reply = client.post(f"{staff}/messages", json={"body": "Checking"}, headers=staff_key)
    reply_again = client.post(f"{staff}/messages", json={"body": "Checking"}, headers=staff_key)
    assert reply.status_code == reply_again.status_code == 201
    assert reply_again.json() == reply.json()
    messages = client.get(f"{TICKETS}/{ticket['id']}", headers=me).json()["messages"]
    assert [m["body"] for m in messages][-2:] == ["Any news?", "Checking"]
    reused = client.post(f"{staff}/messages", json={"body": "Different"}, headers=staff_key)
    assert reused.status_code == 409 and reused.json()["error"] == "idempotency_conflict"

    status_key = {**OPS, "Idempotency-Key": "support-status-0001"}
    closed = client.post(f"{staff}/status", json={"status": "closed"}, headers=status_key)
    replayed = client.post(f"{staff}/status", json={"status": "closed"}, headers=status_key)
    assert closed.status_code == replayed.status_code == 200
    assert replayed.json() == closed.json()


def test_payout_release_and_reconcile_accept_an_optional_key(client: TestClient) -> None:
    schema = client.get("/openapi.json").json()
    for path, method in (
        ("/v1/loans/{loan_id}/payout", "post"),
        ("/v1/loans/{loan_id}/payments/{payment_id}/reconcile", "post"),
    ):
        params = schema["paths"][path][method]["parameters"]
        [key] = [p for p in params if p["name"] == "Idempotency-Key"]
        assert key["required"] is False
