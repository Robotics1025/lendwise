"""Borrowing limits and limit policies over HTTP (docs/api/mvp-contract.md, ADR 0007)."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.credit.application.service import CreditService
from lending.credit.infrastructure.in_memory import AllBorrowers, InMemoryCreditStore
from lending.main import create_app
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
)
from lending.shared.presentation.auth import DevHeaderAuthenticator
from tests.credit_support import SEED_LEVELS
from tests.support import FixedClock, make_origination_service


def who(actor_id: str, roles: str) -> dict[str, str]:
    return {"X-Dev-Actor-Id": actor_id, "X-Dev-Actor-Roles": roles}


PM = who("pm-1", "admin")
PM_APPROVER = who("pm-1", "admin,admin")
APPROVER = who("ap-1", "admin")
CREDIT_MANAGER = who("cm-1", "admin")
OFFICER = who("lo-1", "admin")
AUDITOR = who("au-1", "auditor")
BORROWER = who("b-1", "borrower")
POLICIES = "/v1/limit-policies"
POLICY_BODY: dict[str, Any] = {
    "levels": [
        {
            "level": i,
            "limit": a,
            "monthly_interest_rate": "2.5",
            "fee_percent": "0",
            "late_fee_percent": "2",
        }
        for i, a in enumerate(SEED_LEVELS, start=1)
    ],
    "min_amount": "50000",
    "start_level": 1,
    "default_after_days": 30,
}


def key(headers: dict[str, str], value: str) -> dict[str, str]:
    return {**headers, "Idempotency-Key": value}


@pytest.fixture
def client() -> Iterator[TestClient]:
    clock = FixedClock()
    credit = CreditService(
        uow_factory=InMemoryCreditStore().unit_of_work,
        clock=clock,
        borrowers=AllBorrowers(unknown=frozenset({"nobody"})),
    )
    origination = make_origination_service(
        uow_factory=InMemoryOriginationStore().unit_of_work,
        catalog=InMemoryProductCatalog([]),
        clock=clock,
    )
    app = create_app(
        origination_service=origination,
        authenticator=DevHeaderAuthenticator(),
        credit_service=credit,
    )
    with TestClient(app) as test_client:
        yield test_client


def publish_seed(client: TestClient) -> None:
    assert (
        client.post(POLICIES, json=POLICY_BODY, headers=key(PM, "draft-key-1")).status_code == 201
    )
    response = client.post(f"{POLICIES}/1/publication", headers=key(APPROVER, "publish-key-1"))
    assert response.status_code == 200, response.text


def adjust(client: TestClient, headers: dict[str, str] = CREDIT_MANAGER, **body: Any) -> Any:
    payload = {"limit": "750000", "reason": "Verified payslips"} | body
    return client.post(
        "/v1/borrowers/b-1/borrowing-limit/adjustments",
        json=payload,
        headers=key(headers, "adjust-key-1"),
    )


def test_policy_lifecycle_shapes(client: TestClient) -> None:
    draft = client.post(POLICIES, json=POLICY_BODY, headers=key(PM, "draft-key-1"))
    assert draft.status_code == 201
    body = draft.json()
    assert set(body) == {
        "levels",
        "start_level",
        "default_after_days",
        "min_amount",
        "version",
        "status",
        "author_id",
        "approver_id",
        "created_at",
        "published_at",
    }
    assert body["levels"][0] == {
        "level": 1,
        "limit": "100000",
        "monthly_interest_rate": "2.5",
        "fee_percent": "0",
        "late_fee_percent": "2",
    }
    assert body["min_amount"] == "50000"
    assert (body["status"], body["approver_id"], body["published_at"]) == ("draft", None, None)

    revised = client.patch(
        f"{POLICIES}/1", json=POLICY_BODY | {"start_level": 2}, headers=key(PM, "revise-key-1")
    )
    assert revised.json()["start_level"] == 2

    published = client.post(f"{POLICIES}/1/publication", headers=key(APPROVER, "publish-key-1"))
    assert published.json()["status"] == "published"
    listed = client.get(POLICIES, headers=AUDITOR)
    assert [v["status"] for v in listed.json()] == ["published"]


def test_admin_can_publish_their_own_policy(client: TestClient) -> None:
    client.post(POLICIES, json=POLICY_BODY, headers=key(PM_APPROVER, "draft-key-1"))
    response = client.post(f"{POLICIES}/1/publication", headers=key(PM_APPROVER, "publish-key-1"))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "published"
    assert body["author_id"] == "pm-1"
    assert body["approver_id"] == "pm-1"


def test_another_admin_can_edit_the_draft_and_auditor_is_forbidden(client: TestClient) -> None:
    client.post(POLICIES, json=POLICY_BODY, headers=key(PM, "draft-key-1"))
    revised = client.patch(
        f"{POLICIES}/1",
        json=POLICY_BODY | {"start_level": 2},
        headers=key(who("pm-2", "admin"), "rev-key-1"),
    )
    assert revised.status_code == 200, revised.text
    assert revised.json()["start_level"] == 2
    assert revised.json()["author_id"] == "pm-1"
    assert (
        client.patch(
            f"{POLICIES}/1", json=POLICY_BODY, headers=key(AUDITOR, "rev-key-auditor")
        ).status_code
        == 403
    )
    publish_resp = client.post(
        f"{POLICIES}/1/publication", headers=key(AUDITOR, "pub-key-auditor")
    )
    assert publish_resp.status_code == 403


def test_policy_writes_need_an_idempotency_key_and_valid_terms(client: TestClient) -> None:
    assert client.post(POLICIES, json=POLICY_BODY, headers=PM).status_code == 422
    bad = POLICY_BODY | {"levels": [{"level": 1, "limit": 100000}]}
    assert client.post(POLICIES, json=bad, headers=key(PM, "draft-key-2")).status_code == 422
    descending = POLICY_BODY | {
        "levels": [{"level": 1, "limit": "200000"}, {"level": 2, "limit": "100000"}]
    }
    response = client.post(POLICIES, json=descending, headers=key(PM, "draft-key-3"))
    assert (response.status_code, response.json()["error"]) == (422, "domain_rule_violation")


def test_limits_answer_503_before_any_policy_is_published(client: TestClient) -> None:
    response = client.get("/v1/me/borrowing-limit", headers=BORROWER)
    assert (response.status_code, response.json()["error"]) == (503, "limit_policy_missing")


def test_borrower_reads_their_limit_without_history(client: TestClient) -> None:
    publish_seed(client)
    response = client.get("/v1/me/borrowing-limit", headers=BORROWER)

    assert response.status_code == 200
    body = response.json()
    updated_at = body.pop("updated_at")
    assert updated_at.endswith("+00:00")
    assert body == {
        "borrower_id": "b-1",
        "currency": "UGX",
        "limit": "100000",
        "level": 1,
        "status": "active",
        "source": "policy",
        "levels": POLICY_BODY["levels"],
        "next_limit": "200000",
        "how_to_increase": "Repay on time to unlock UGX 200,000",
    }


def test_manual_adjustment_over_http_is_audited_and_idempotent(client: TestClient) -> None:
    publish_seed(client)
    first = adjust(client)
    assert first.status_code == 200
    assert (first.json()["limit"], first.json()["source"], first.json()["level"]) == (
        "750000",
        "manual",
        None,
    )
    assert "history" not in first.json()
    assert adjust(client).json() == first.json()
    conflict = adjust(client, limit="1")
    assert (conflict.status_code, conflict.json()["error"]) == (409, "idempotency_conflict")

    staff = client.get("/v1/borrowers/b-1/borrowing-limit", headers=OFFICER).json()
    assert [h["cause"] for h in staff["history"]] == ["manual", "policy_start"]
    manual = staff["history"][0]
    assert (manual["actor_id"], manual["reason"]) == ("cm-1", "Verified payslips")
    assert (manual["from_limit"], manual["to_limit"]) == ("100000", "750000")


@pytest.mark.parametrize(
    "body",
    [
        {"limit": "5000001"},
        {"reason": "shrt"},
        {"reason": "x" * 501},
        {"limit": "-1"},
        {"limit": 5},
    ],
)
def test_adjustment_validation(client: TestClient, body: dict[str, Any]) -> None:
    publish_seed(client)
    assert adjust(client, **body).status_code == 422


def test_borrowers_cannot_reach_staff_endpoints(client: TestClient) -> None:
    publish_seed(client)
    assert client.get("/v1/borrowers/b-1/borrowing-limit", headers=BORROWER).status_code == 403
    assert adjust(client, headers=BORROWER).status_code == 403
    assert client.get(POLICIES, headers=BORROWER).status_code == 403
    response = client.post(POLICIES, json=POLICY_BODY, headers=key(BORROWER, "draft-key-9"))
    assert response.status_code == 403


@pytest.mark.parametrize("headers", [AUDITOR])
def test_only_admins_adjust_limits(client: TestClient, headers: dict[str, str]) -> None:
    publish_seed(client)
    assert adjust(client, headers=headers).status_code == 403


def test_staff_cannot_read_their_own_limit_as_a_borrower(client: TestClient) -> None:
    publish_seed(client)
    assert client.get("/v1/me/borrowing-limit", headers=OFFICER).status_code == 403


def test_unknown_borrower_is_404_and_requests_need_authentication(client: TestClient) -> None:
    publish_seed(client)
    assert client.get("/v1/borrowers/nobody/borrowing-limit", headers=OFFICER).status_code == 404
    assert client.get("/v1/me/borrowing-limit").status_code == 401
