"""Activity timeline, reason codes, metrics and `GET /v1/me` (plan Task B6).

Runs against the in-memory store and PostgreSQL (see `uow_factory`).
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from datetime import timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.main import create_app
from lending.origination.application.ports import UnitOfWork
from lending.origination.infrastructure.in_memory import InMemoryProductCatalog
from lending.shared.presentation.auth import DevHeaderAuthenticator
from tests.support import FixedClock, load_config, make_origination_service

from .test_http_api import BORROWER, OFFICER, submit, with_key

MANAGER = {"X-Dev-Actor-Id": "manager-1", "X-Dev-Actor-Roles": "credit_manager"}
AUDITOR = {"X-Dev-Actor-Id": "auditor-1", "X-Dev-Actor-Roles": "auditor"}
PRODUCT_MANAGER = {"X-Dev-Actor-Id": "pm-1", "X-Dev-Actor-Roles": "product_manager"}


@pytest.fixture
def client(
    uow_factory: Callable[[], UnitOfWork], clock: FixedClock, catalog: InMemoryProductCatalog
) -> Iterator[TestClient]:
    service = make_origination_service(
        uow_factory=uow_factory, catalog=catalog, clock=clock, one_loan_at_a_time=False
    )
    app = create_app(origination_service=service, authenticator=DevHeaderAuthenticator())
    with TestClient(app) as test_client:
        yield test_client


def assign(client: TestClient, app_id: str, headers: dict[str, str] = OFFICER) -> Any:
    return client.post(
        f"/v1/loan-applications/{app_id}/assignment",
        json={"assignee_id": "officer-1"},
        headers=with_key(headers, f"assign-{app_id[:8]}"),
    )


def decide(client: TestClient, app_id: str, outcome: str, codes: list[str]) -> Any:
    return client.post(
        f"/v1/loan-applications/{app_id}/decision",
        json={"outcome": outcome, "reason_codes": codes, "note": "internal"},
        headers=with_key(OFFICER, f"decide-{app_id[:8]}"),
    )


# --- Activity ------------------------------------------------------------------------------


def test_activity_lists_events_in_order_with_summaries(
    client: TestClient, clock: FixedClock
) -> None:
    app_id = submit(client).json()["id"]
    clock.current += timedelta(hours=1)
    assign(client, app_id, headers=MANAGER)
    clock.current += timedelta(hours=1)
    decide(client, app_id, "approve", ["A01"])

    response = client.get(f"/v1/loan-applications/{app_id}/activity", headers=OFFICER)

    assert response.status_code == 200
    start = clock.current - timedelta(hours=2)
    assert response.json() == [
        {
            "event_type": "ApplicationSubmitted",
            "occurred_at": start.isoformat(),
            "actor_id": "borrower-1",
            "summary": "Submitted by borrower-1: UGX 1,000,000 over 6 months",
        },
        {
            "event_type": "ApplicationAssigned",
            "occurred_at": (start + timedelta(hours=1)).isoformat(),
            "actor_id": "manager-1",
            "summary": "Assigned to officer-1 by manager-1",
        },
        {
            "event_type": "LoanApproved",
            "occurred_at": clock.current.isoformat(),
            "actor_id": "officer-1",
            "summary": "Approved by officer-1 (A01)",
        },
    ]


def test_activity_shows_rejection_acceptance_and_never_the_note(
    client: TestClient, clock: FixedClock
) -> None:
    rejected = submit(client, key="submit-key-r").json()["id"]
    decide(client, rejected, "reject", ["R01", "R04"])
    accepted = submit(client, key="submit-key-a").json()["id"]
    offer = decide(client, accepted, "approve", ["A01"]).json()["offer"]
    client.post(
        f"/v1/loan-applications/{accepted}/offer/acceptance",
        json={
            "quote_total_repayable": offer["quote"]["total_repayable"],
            "confirmation_text": offer["confirmation_text_required"],
        },
        headers=with_key(BORROWER, "accept-key-1"),
    )

    rejected_log = client.get(f"/v1/loan-applications/{rejected}/activity", headers=AUDITOR)
    accepted_log = client.get(f"/v1/loan-applications/{accepted}/activity", headers=AUDITOR)

    assert rejected_log.json()[-1]["summary"] == "Rejected by officer-1 (R01, R04)"
    assert accepted_log.json()[-1] == {
        "event_type": "OfferAccepted",
        "occurred_at": clock.current.isoformat(),
        "actor_id": "borrower-1",
        "summary": "Offer accepted by borrower-1",
    }
    assert "internal" not in str(rejected_log.json()) + str(accepted_log.json())


def test_activity_is_staff_only(client: TestClient) -> None:
    app_id = submit(client).json()["id"]
    assert (
        client.get(f"/v1/loan-applications/{app_id}/activity", headers=BORROWER).status_code == 403
    )
    assert (
        client.get(f"/v1/loan-applications/{app_id}/activity", headers=PRODUCT_MANAGER).status_code
        == 403
    )
    assert client.get(f"/v1/loan-applications/{app_id}/activity").status_code == 401


def test_activity_for_unknown_application_is_404(client: TestClient) -> None:
    response = client.get(
        "/v1/loan-applications/7f1c8a2e-0000-0000-0000-000000000000/activity", headers=OFFICER
    )
    assert response.status_code == 404


# --- Reason codes --------------------------------------------------------------------------


def test_reason_codes_endpoint_returns_the_catalogue(client: TestClient) -> None:
    response = client.get("/v1/reason-codes", headers=OFFICER)

    assert response.status_code == 200
    expected = [
        {k: row[k] for k in ("code", "label", "borrower_text", "outcome")}
        for row in load_config("reason-codes.json")["codes"]
    ]
    assert response.json() == expected


def test_reason_codes_are_staff_only(client: TestClient) -> None:
    assert client.get("/v1/reason-codes", headers=BORROWER).status_code == 403
    assert client.get("/v1/reason-codes").status_code == 401


# --- Metrics -------------------------------------------------------------------------------


def test_metrics_with_three_decisions(client: TestClient, clock: FixedClock) -> None:
    # SUBMITTED_AT is Thu 2026-10-01 12:00 Kampala; the SLA deadline is Tue 09:00 Kampala.
    start = clock.current
    ids = [submit(client, key=f"submit-key-{n}").json()["id"] for n in range(4)]
    for app_id, hours, outcome, code in (
        (ids[0], 2, "approve", "A01"),
        (ids[1], 4, "approve", "A01"),
        (ids[2], 30, "reject", "R01"),
    ):
        clock.current = start + timedelta(hours=hours)
        assert decide(client, app_id, outcome, [code]).status_code == 200
    clock.current = start + timedelta(days=5)  # Tue 12:00 Kampala: the open one is overdue

    response = client.get("/v1/origination/metrics", headers=MANAGER)

    assert response.status_code == 200
    body = response.json()
    per_day = body.pop("submitted_per_day")
    assert body == {
        "open_applications": 1,
        "sla_breaches": 1,
        "approval_rate_30d": "66.7",
        "median_hours_to_decision_30d": "4.0",
        "p90_hours_to_decision_30d": "24.8",
    }
    assert len(per_day) == 30
    assert per_day[-1] == {"date": "2026-10-06", "count": 0}
    assert {"date": "2026-10-01", "count": 4} in per_day
    assert sum(day["count"] for day in per_day) == 4


def test_metrics_without_decisions_are_null(client: TestClient) -> None:
    body = client.get("/v1/origination/metrics", headers=AUDITOR).json()
    assert (
        body["approval_rate_30d"],
        body["median_hours_to_decision_30d"],
        body["p90_hours_to_decision_30d"],
    ) == (None, None, None)
    assert body["open_applications"] == body["sla_breaches"] == 0


def test_metrics_are_staff_only(client: TestClient) -> None:
    assert client.get("/v1/origination/metrics", headers=BORROWER).status_code == 403


# --- Me ------------------------------------------------------------------------------------


def test_me_echoes_id_and_roles(client: TestClient) -> None:
    headers = {"X-Dev-Actor-Id": "staff-7", "X-Dev-Actor-Roles": "loan_officer,borrower"}

    response = client.get("/v1/me", headers=headers)

    assert response.status_code == 200
    assert response.json() == {
        "id": "staff-7",
        "roles": ["borrower", "loan_officer"],
        "email": None,
        "email_verified": False,
        "display_name": None,
        "mobile_money_number": None,
        "phone_number": None,
        "marketing_opt_in": False,
        "credit_profile_completed": False,
        "onboarding_completed": False,
        "identity_status": "not_started",
        "profile": None,
        "avatar_version": None,
    }


def test_me_requires_authentication(client: TestClient) -> None:
    response = client.get("/v1/me")
    assert (response.status_code, response.json()["error"]) == (401, "authentication_required")
