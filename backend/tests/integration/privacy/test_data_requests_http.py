"""Data-rights requests over HTTP through the full development wiring (fake SMS sign-in)."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from lending.main import _compose

OPS = {"X-Dev-Actor-Id": "ops-1", "X-Dev-Actor-Roles": "operations"}
AUDITOR = {"X-Dev-Actor-Id": "auditor-1", "X-Dev-Actor-Roles": "auditor"}
OFFICER = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "loan_officer"}
_KEYS = iter(range(1, 100_000))


def keyed(headers: dict[str, str]) -> dict[str, str]:
    """`headers` with a fresh Idempotency-Key (required on a decision)."""
    return {**headers, "Idempotency-Key": f"privacy-test-{next(_KEYS):06d}"}


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[TestClient]:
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
    )
    with TestClient(app) as test_client:
        yield test_client


def _borrower(client: TestClient, phone: str = "+256701000009") -> dict[str, str]:
    session = client.post("/v1/auth/phone", json={"id_token": f"dev-sms:{phone}", "pin": "4071"})
    assert session.status_code == 200, session.text
    return {"Authorization": f"Bearer {session.json()['token']}"}


def test_a_borrower_submits_and_lists_requests(client: TestClient) -> None:
    me = _borrower(client)
    created = client.post(
        "/v1/me/data-requests", json={"kind": "deletion", "details": "Close my account"}, headers=me
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert {"id", "kind", "status", "created_at", "due_at"} <= body.keys()
    assert (body["kind"], body["status"]) == ("deletion", "received")
    assert "loan records" in body["retention_notice"]
    assert "decided_by" not in body and "borrower_id" not in body
    assert created.headers["Cache-Control"] == "no-store"
    assert client.get("/v1/me/data-requests", headers=me).json() == [body]


def test_a_second_open_request_of_a_kind_is_409(client: TestClient) -> None:
    me = _borrower(client)
    first = client.post("/v1/me/data-requests", json={"kind": "access"}, headers=me).json()
    again = client.post("/v1/me/data-requests", json={"kind": "access"}, headers=me)
    assert again.status_code == 409
    assert again.json()["error"] == "data_request_open"
    assert again.json()["request_id"] == first["id"]


def test_an_idempotency_key_replays_the_request(client: TestClient) -> None:
    me = {**_borrower(client), "Idempotency-Key": "privacy-key-1"}
    first = client.post("/v1/me/data-requests", json={"kind": "access"}, headers=me)
    replay = client.post("/v1/me/data-requests", json={"kind": "access"}, headers=me)
    assert first.status_code == replay.status_code == 201
    assert replay.json() == first.json()
    other = client.post("/v1/me/data-requests", json={"kind": "correction"}, headers=me)
    assert other.status_code == 409 and other.json()["error"] == "idempotency_conflict"


def test_bodies_are_validated(client: TestClient) -> None:
    me = _borrower(client)
    for body in (
        {"kind": "erase"},
        {"kind": "access", "details": "x" * 1001},
        {"kind": "access", "extra": 1},
        {},
    ):
        assert client.post("/v1/me/data-requests", json=body, headers=me).status_code == 422


def test_hidden_characters_in_details_are_a_422_not_a_500(client: TestClient) -> None:
    me = _borrower(client)
    response = client.post(
        "/v1/me/data-requests",
        json={"kind": "access", "details": "copy\u0000please"},
        headers={**me, "Idempotency-Key": "nul-request-0001"},
    )
    assert response.status_code == 422, response.text
    assert response.json()["fields"] == [
        {"field": "details", "message": "details contains a character that is not allowed"}
    ]


def test_staff_list_and_decide_with_permissions(client: TestClient) -> None:
    me = _borrower(client)
    created = client.post("/v1/me/data-requests", json={"kind": "access"}, headers=me).json()

    assert client.get("/v1/data-requests").status_code == 401
    assert client.get("/v1/data-requests", headers=OFFICER).status_code == 403
    assert client.get("/v1/data-requests", headers=me).status_code == 403
    [listed] = client.get("/v1/data-requests?status=received", headers=AUDITOR).json()
    assert listed["id"] == created["id"] and listed["overdue"] is False
    assert client.get("/v1/data-requests?status=nope", headers=OPS).status_code == 422

    decision = {"outcome": "completed", "note": "Copy sent to your email"}
    path = f"/v1/data-requests/{created['id']}/decision"
    assert client.post(path, json=decision, headers=keyed(AUDITOR)).status_code == 403
    assert client.post(path, json=decision, headers=keyed(me)).status_code == 403
    assert (
        client.post(path, json={"outcome": "completed", "note": ""}, headers=keyed(OPS)).status_code
        == 422
    )
    decided = client.post(path, json=decision, headers=keyed(OPS))
    assert decided.status_code == 200, decided.text
    assert (decided.json()["status"], decided.json()["decided_by"]) == ("completed", "ops-1")
    assert client.post(path, json=decision, headers=keyed(OPS)).status_code == 409
    missing = "/v1/data-requests/00000000-0000-4000-8000-000000000000/decision"
    assert client.post(missing, json=decision, headers=keyed(OPS)).status_code == 404

    [mine] = client.get("/v1/me/data-requests", headers=me).json()
    assert (mine["status"], mine["note"]) == ("completed", "Copy sent to your email")


def test_borrowers_see_only_their_own_requests(client: TestClient) -> None:
    amina = _borrower(client, "+256701000009")
    brian = _borrower(client, "+256701000010")
    client.post("/v1/me/data-requests", json={"kind": "access"}, headers=amina)
    assert client.get("/v1/me/data-requests", headers=brian).json() == []
    assert client.get("/v1/me/data-requests").status_code == 401


def test_a_decision_needs_an_idempotency_key_and_replays_with_it(client: TestClient) -> None:
    me = _borrower(client)
    created = client.post("/v1/me/data-requests", json={"kind": "access"}, headers=me).json()
    path = f"/v1/data-requests/{created['id']}/decision"
    decision = {"outcome": "completed", "note": "Copy sent"}

    assert client.post(path, json=decision, headers=OPS).status_code == 422
    with_key = {**OPS, "Idempotency-Key": "privacy-decide-0001"}
    first = client.post(path, json=decision, headers=with_key)
    replay = client.post(path, json=decision, headers=with_key)
    assert first.status_code == replay.status_code == 200
    assert replay.json() == first.json()
    other = client.post(path, json={**decision, "note": "Other"}, headers=with_key)
    assert other.status_code == 409 and other.json()["error"] == "idempotency_conflict"
