"""End-to-end HTTP behaviour of the origination API, wired with in-memory adapters."""

from collections.abc import Iterator
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from lending.main import create_app, create_dev_app
from lending.origination.domain.loan_application import ProductTerms
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
)
from lending.shared.domain.model import DomainError, StateConflict
from lending.shared.presentation.auth import DevHeaderAuthenticator
from lending.shared.presentation.errors import install_error_handlers
from tests.support import FixedClock, make_origination_service
from tests.support_auth import sign_up_and_in
from tests.support_kyc import submit_identity

BASE = "/v1/loan-applications"

BORROWER = {"X-Dev-Actor-Id": "borrower-1", "X-Dev-Actor-Roles": "borrower"}
OTHER_BORROWER = {"X-Dev-Actor-Id": "borrower-2", "X-Dev-Actor-Roles": "borrower"}
OFFICER = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "admin"}


APPLICANT = {
    "income_source": "salaried",
    "monthly_income": "1500000",
    "existing_loans": "0",
    "purpose": "School fees",
    "weekly_affordable_repayment": "60000",
}


def submit_body(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "product_id": "personal-loan",
        "product_version": 1,
        "amount": "1000000",
        "currency": "UGX",
        "term": 6,
        "term_unit": "month",
        "applicant": dict(APPLICANT),
    }
    body.update(overrides)
    return body


def with_key(headers: dict[str, str], key: str) -> dict[str, str]:
    return {**headers, "Idempotency-Key": key}


@pytest.fixture
def client(
    store: InMemoryOriginationStore, clock: FixedClock, personal_loan_v1: ProductTerms
) -> Iterator[TestClient]:
    service = make_origination_service(
        uow_factory=store.unit_of_work,
        catalog=InMemoryProductCatalog([personal_loan_v1]),
        clock=clock,
    )
    app = create_app(origination_service=service, authenticator=DevHeaderAuthenticator())
    with TestClient(app) as test_client:
        yield test_client


def submit(
    client: TestClient,
    key: str = "submit-key-0001",
    headers: dict[str, str] = BORROWER,
    **overrides: Any,
) -> Any:
    return client.post(BASE, json=submit_body(**overrides), headers=with_key(headers, key))


def decide(
    client: TestClient,
    application_id: str,
    key: str = "decide-key-0001",
    headers: dict[str, str] = OFFICER,
    outcome: str = "approve",
    codes: list[str] | None = None,
) -> Any:
    if codes is None:
        codes = ["A01"] if outcome == "approve" else ["R01"]
    return client.post(
        f"{BASE}/{application_id}/decision",
        json={"outcome": outcome, "reason_codes": codes, "note": "Income verified"},
        headers=with_key(headers, key),
    )


# --- Submission ---------------------------------------------------------------------------


def test_submit_returns_201_and_application_can_be_read(client: TestClient) -> None:
    response = submit(client)

    assert response.status_code == 201
    body = response.json()
    assert body["borrower_id"] == "borrower-1"
    assert body["amount"] == "1000000"
    assert body["currency"] == "UGX"
    assert body["status"] == "submitted"
    assert body["decision"] is None

    fetched = client.get(f"{BASE}/{body['id']}", headers=BORROWER)
    assert fetched.status_code == 200
    assert fetched.json() == body


def test_submit_replay_with_same_key_returns_same_application(
    client: TestClient, store: InMemoryOriginationStore
) -> None:
    first = submit(client)
    second = submit(client)

    assert second.status_code == 201
    assert second.json()["id"] == first.json()["id"]
    assert len(store.applications) == 1


def test_same_key_with_different_body_conflicts(client: TestClient) -> None:
    submit(client)
    response = submit(client, amount="2000000")

    assert response.status_code == 409
    assert response.json()["error"] == "idempotency_conflict"


def test_borrower_id_cannot_be_supplied_in_body(
    client: TestClient, store: InMemoryOriginationStore
) -> None:
    response = submit(client, borrower_id="borrower-2")

    assert response.status_code == 422
    assert store.applications == {}


@pytest.mark.parametrize("amount", [1000000, 1000000.0])
def test_numeric_json_amount_is_rejected(client: TestClient, amount: object) -> None:
    response = submit(client, amount=amount)
    assert response.status_code == 422


@pytest.mark.parametrize("amount", ["1e6", "-100000", "abc", ""])
def test_malformed_amount_string_is_rejected(client: TestClient, amount: str) -> None:
    assert submit(client, amount=amount).status_code == 422


def test_out_of_bounds_amount_is_rejected(
    client: TestClient, store: InMemoryOriginationStore
) -> None:
    response = submit(client, amount="99999")

    assert response.status_code == 422
    assert response.json()["error"] == "domain_rule_violation"
    assert "amount" in response.json()["detail"]
    assert store.applications == {}


def test_missing_idempotency_key_is_rejected(client: TestClient) -> None:
    response = client.post(BASE, json=submit_body(), headers=BORROWER)
    assert response.status_code == 422


def test_too_short_idempotency_key_is_rejected(client: TestClient) -> None:
    assert submit(client, key="short").status_code == 422


def test_unknown_product_version_is_404(client: TestClient) -> None:
    response = submit(client, product_version=2)
    assert response.status_code == 404
    assert response.json()["error"] == "not_found"


# --- Authentication -----------------------------------------------------------------------


def test_request_without_credentials_is_401(client: TestClient) -> None:
    response = client.post(BASE, json=submit_body(), headers={"Idempotency-Key": "submit-key-1"})

    assert response.status_code == 401
    assert response.json()["error"] == "authentication_required"


def test_unknown_role_is_401(client: TestClient) -> None:
    headers = {"X-Dev-Actor-Id": "x", "X-Dev-Actor-Roles": "borrower,superuser"}
    response = client.get(f"{BASE}/anything", headers=headers)

    assert response.status_code == 401
    assert response.json()["error"] == "authentication_required"


# --- Decisions ----------------------------------------------------------------------------


def test_officer_approves_application(client: TestClient, clock: FixedClock) -> None:
    app_id = submit(client).json()["id"]
    clock.current += timedelta(hours=1)

    response = decide(client, app_id)

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "approved"
    assert body["decision"] == {
        "outcome": "approve",
        "reason_codes": ["A01"],
        "decided_at": clock.current.isoformat(),
        "actor_id": "officer-1",
        "note": "Income verified",
    }
    assert body["offer"]["quote"]["total_repayable"] == "1089300"


def test_second_approval_with_new_key_is_state_conflict(client: TestClient) -> None:
    app_id = submit(client).json()["id"]
    decide(client, app_id, key="decide-key-0001")

    response = decide(client, app_id, key="decide-key-0002")

    assert response.status_code == 409
    assert response.json()["error"] == "state_conflict"


def test_decision_replay_with_same_key_returns_same_result(client: TestClient) -> None:
    app_id = submit(client).json()["id"]
    first = decide(client, app_id)
    second = decide(client, app_id)

    assert second.status_code == 200
    assert second.json() == first.json()


def test_unknown_outcome_is_rejected(client: TestClient) -> None:
    app_id = submit(client).json()["id"]
    assert decide(client, app_id, outcome="maybe").status_code == 422


# --- Permissions --------------------------------------------------------------------------


def test_borrower_cannot_decide(client: TestClient) -> None:
    app_id = submit(client).json()["id"]

    response = decide(client, app_id, headers=OTHER_BORROWER)

    assert response.status_code == 403
    assert response.json()["error"] == "permission_denied"


def test_other_borrower_gets_404(client: TestClient) -> None:
    app_id = submit(client).json()["id"]

    response = client.get(f"{BASE}/{app_id}", headers=OTHER_BORROWER)

    assert response.status_code == 404
    assert response.json()["error"] == "not_found"


def test_officer_reads_any_application(client: TestClient) -> None:
    app_id = submit(client).json()["id"]
    assert client.get(f"{BASE}/{app_id}", headers=OFFICER).status_code == 200


def test_officer_cannot_submit(client: TestClient, store: InMemoryOriginationStore) -> None:
    response = client.post(BASE, json=submit_body(), headers=with_key(OFFICER, "submit-key-1"))

    assert response.status_code == 403
    assert store.applications == {}


# --- Error mapping and composition --------------------------------------------------------


def test_state_conflict_wins_over_domain_error_handler() -> None:
    app = FastAPI()
    install_error_handlers(app)

    @app.get("/state")
    def raise_state_conflict() -> None:
        raise StateConflict("already approved")

    @app.get("/domain")
    def raise_domain_error() -> None:
        raise DomainError("rule broken")

    client = TestClient(app)
    state = client.get("/state")
    domain = client.get("/domain")

    assert (state.status_code, state.json()) == (
        409,
        {"error": "state_conflict", "detail": "already approved"},
    )
    assert (domain.status_code, domain.json()["error"]) == (422, "domain_rule_violation")


def test_health(client: TestClient) -> None:
    response = client.get("/health")
    assert (response.status_code, response.json()) == (200, {"status": "ok"})


def test_dev_app_refuses_to_start_outside_development(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("LENDING_ENV", raising=False)
    with pytest.raises(RuntimeError, match="LENDING_ENV"):
        create_dev_app()

    monkeypatch.setenv("LENDING_ENV", "production")
    with pytest.raises(RuntimeError, match="LENDING_ENV"):
        create_dev_app()


# The dev app seeds placeholder levels; a new borrower is on level 1 (ADR 0032).
DEV_PRODUCT: dict[str, Any] = {"product_id": "level-1", "term": 28, "term_unit": "day"}


def test_dev_app_starts_in_development(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture, tmp_path: Path
) -> None:
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.setenv("KYC_STORAGE_DIR", str(tmp_path))
    monkeypatch.setenv("LENDING_FAKE_SMS", "1")  # email borrowers prove their phone (ADR 0022)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("SMTP_PASSWORD", raising=False)
    with TestClient(create_dev_app()) as dev_client:
        # Borrowers must use an account session; staff still use dev headers.
        assert submit(dev_client, **DEV_PRODUCT).status_code == 401
        borrower = sign_up_and_in(dev_client, caplog)
        assert (
            submit(dev_client, headers=borrower, **DEV_PRODUCT).json()["error"]
            == "identity_not_submitted"
        )
        submit_identity(dev_client, borrower)
        # The seeded placeholder policy starts every borrower at UGX 100,000 (ADR 0007).
        above = submit(dev_client, headers=borrower, **DEV_PRODUCT)
        assert above.status_code == 422
        assert above.json()["error"] == "amount_above_limit"
        assert above.json()["limit"] == "100000"
        within = submit(
            dev_client, "submit-key-0002", headers=borrower, amount="100000", **DEV_PRODUCT
        )
        app_id = within.json()["id"]
        assert dev_client.get(f"{BASE}/{app_id}", headers=OFFICER).status_code == 200


# --- Lifecycle over HTTP (Task B4) --------------------------------------------------------

MANAGER = {"X-Dev-Actor-Id": "manager-1", "X-Dev-Actor-Roles": "admin"}


def accept(client: TestClient, app_id: str, body: dict[str, Any], key: str = "accept-key-1") -> Any:
    return client.post(
        f"{BASE}/{app_id}/offer/acceptance", json=body, headers=with_key(BORROWER, key)
    )


def offer_body(view: dict[str, Any]) -> dict[str, Any]:
    return {
        "quote_total_repayable": view["offer"]["quote"]["total_repayable"],
        "confirmation_text": view["offer"]["confirmation_text_required"],
    }


def test_submit_without_applicant_is_rejected(client: TestClient) -> None:
    body = submit_body()
    del body["applicant"]
    response = client.post(BASE, json=body, headers=with_key(BORROWER, "submit-key-9"))
    assert response.status_code == 422


def test_bad_profile_field_is_named_in_the_error(client: TestClient) -> None:
    response = submit(client, applicant={**APPLICANT, "purpose": "x"})
    assert (response.status_code, response.json()["error"]) == (422, "domain_rule_violation")
    assert "applicant.purpose" in response.json()["detail"]


@pytest.mark.parametrize("field", ["nin", "date_of_birth", "mobile_money_number"])
def test_identity_fields_cannot_be_typed_in(client: TestClient, field: str) -> None:
    """They are copied from the borrower's account (ADR 0006), never taken from the body."""
    response = submit(client, applicant={**APPLICANT, field: "CM90012345678A"})
    assert response.status_code == 422


def test_purpose_alone_is_enough_to_apply(client: TestClient) -> None:
    """The app asks only why the borrower wants the loan (ADR 0014); income answers are optional."""
    response = submit(client, applicant={"purpose": "business"})
    assert response.status_code == 201, response.text
    staff = client.get(f"{BASE}/{response.json()['id']}", headers=OFFICER).json()
    applicant = staff["applicant"]
    assert applicant["purpose"] == "business"
    for field in (
        "income_source",
        "monthly_income",
        "existing_loans",
        "weekly_affordable_repayment",
    ):
        assert applicant[field] is None


def test_numeric_profile_income_is_rejected(client: TestClient) -> None:
    assert submit(client, applicant={**APPLICANT, "monthly_income": 1500000}).status_code == 422


@pytest.mark.parametrize("codes", [[], ["R01", "R02", "R03", "R04", "R05"]])
def test_decision_needs_one_to_four_codes(client: TestClient, codes: list[str]) -> None:
    app_id = submit(client).json()["id"]
    assert decide(client, app_id, outcome="reject", codes=codes).status_code == 422


def test_wrong_outcome_code_is_domain_rule_violation(client: TestClient) -> None:
    app_id = submit(client).json()["id"]
    response = decide(client, app_id, outcome="approve", codes=["R01"])
    assert (response.status_code, response.json()["error"]) == (422, "domain_rule_violation")


def test_borrower_get_omits_staff_fields(client: TestClient) -> None:
    app_id = submit(client).json()["id"]
    decide(client, app_id)

    borrower_view = client.get(f"{BASE}/{app_id}", headers=BORROWER).json()
    staff_view = client.get(f"{BASE}/{app_id}", headers=OFFICER).json()

    assert set(borrower_view["decision"]) == {"outcome", "reason_codes", "decided_at"}
    assert set(staff_view["decision"]) == {
        "outcome",
        "reason_codes",
        "decided_at",
        "actor_id",
        "note",
    }
    assert set(borrower_view) == {
        "id",
        "borrower_id",
        "product_id",
        "product_version",
        "amount",
        "currency",
        "term",
        "term_unit",
        "status",
        "submitted_at",
        "sla_due_at",
        "applicant",
        "decision",
        "offer",
    }
    assert set(borrower_view["offer"]) == {
        "quote",
        "issued_at",
        "expires_at",
        "accepted_at",
        "confirmation_text_required",
    }


def test_offer_acceptance_happy_path_and_replay(client: TestClient, clock: FixedClock) -> None:
    app_id = submit(client).json()["id"]
    approved = decide(client, app_id).json()
    clock.current += timedelta(hours=3)

    first = accept(client, app_id, offer_body(approved))
    second = accept(client, app_id, offer_body(approved))

    assert first.status_code == 200
    assert first.json()["status"] == "offer_accepted"
    assert first.json()["offer"]["accepted_at"] == clock.current.isoformat()
    assert "actor_id" not in first.json()["decision"]
    assert second.json() == first.json()


def test_stale_total_or_expired_offer_is_409(client: TestClient, clock: FixedClock) -> None:
    app_id = submit(client).json()["id"]
    approved = decide(client, app_id).json()

    stale = accept(client, app_id, {**offer_body(approved), "quote_total_repayable": "1"})
    clock.current += timedelta(days=8)
    expired = accept(client, app_id, offer_body(approved), key="accept-key-2")

    assert (stale.status_code, stale.json()["error"]) == (409, "state_conflict")
    assert (expired.status_code, expired.json()["error"]) == (409, "state_conflict")


def test_numeric_acceptance_total_is_rejected(client: TestClient) -> None:
    app_id = submit(client).json()["id"]
    approved = decide(client, app_id).json()
    body = {**offer_body(approved), "quote_total_repayable": 1089300}
    assert accept(client, app_id, body).status_code == 422


def test_acceptance_by_another_borrower_is_404(client: TestClient) -> None:
    app_id = submit(client).json()["id"]
    approved = decide(client, app_id).json()
    response = client.post(
        f"{BASE}/{app_id}/offer/acceptance",
        json=offer_body(approved),
        headers=with_key(OTHER_BORROWER, "accept-key-1"),
    )
    assert response.status_code == 404


def decline(
    client: TestClient,
    app_id: str,
    headers: dict[str, str] = BORROWER,
    key: str = "decline-key-1",
) -> Any:
    return client.post(f"{BASE}/{app_id}/offer/decline", headers=with_key(headers, key))


def test_offer_decline_happy_path_replay_and_reapply(client: TestClient, clock: FixedClock) -> None:
    app_id = submit(client, key="submit-key-0001").json()["id"]
    decide(client, app_id, key="decide-key-0001")
    clock.current += timedelta(hours=2)

    first = decline(client, app_id)
    second = decline(client, app_id)

    assert first.status_code == 200
    assert first.json()["status"] == "offer_declined"
    assert first.json()["offer"]["accepted_at"] is None
    assert "actor_id" not in first.json()["decision"]
    assert "note" not in first.json()["decision"]
    assert second.status_code == 200
    assert second.json() == first.json()

    staff_list = client.get(BASE, params={"status": "offer_declined"}, headers=OFFICER)
    assert staff_list.status_code == 200
    assert [item["id"] for item in staff_list.json()["items"]] == [app_id]

    reapplied = submit(client, key="submit-key-0002")
    assert reapplied.status_code == 201
    assert reapplied.json()["status"] == "submitted"


def test_offer_decline_requires_idempotency_key(client: TestClient) -> None:
    app_id = submit(client).json()["id"]
    decide(client, app_id)
    assert client.post(f"{BASE}/{app_id}/offer/decline", headers=BORROWER).status_code == 422
    assert decline(client, app_id, key="short").status_code == 422


def test_offer_decline_permissions_and_non_owner(client: TestClient) -> None:
    app_id = submit(client).json()["id"]
    decide(client, app_id)

    assert decline(client, app_id, headers=OTHER_BORROWER).status_code == 404
    assert decline(client, app_id, headers=OFFICER).status_code == 403
    assert client.post(f"{BASE}/{app_id}/offer/decline").status_code == 401


def test_offer_decline_conflicts_on_invalid_states(client: TestClient, clock: FixedClock) -> None:
    submitted_id = submit(client, key="submit-sub").json()["id"]
    assert decline(client, submitted_id, key="decline-sub").status_code == 409

    decide(client, submitted_id, key="d-rej-0001", outcome="reject")
    assert decline(client, submitted_id, key="decline-rej").status_code == 409

    accepted_id = submit(client, key="submit-acc").json()["id"]
    approved = decide(client, accepted_id, key="d-acc-0001").json()
    assert accept(client, accepted_id, offer_body(approved), key="accept-1").status_code == 200
    assert decline(client, accepted_id, key="decline-acc").status_code == 409

    expired_id = submit(client, key="submit-exp", headers=OTHER_BORROWER).json()["id"]
    decide(client, expired_id, key="d-exp-0001")
    clock.current += timedelta(days=8)
    expired = decline(client, expired_id, headers=OTHER_BORROWER, key="decline-exp")
    assert (expired.status_code, expired.json()["error"]) == (409, "state_conflict")

    declined_id = submit(client, key="submit-dec", headers=OTHER_BORROWER).json()["id"]
    decide(client, declined_id, key="d-dec-0001")
    assert decline(client, declined_id, headers=OTHER_BORROWER, key="decline-1").status_code == 200
    again = decline(client, declined_id, headers=OTHER_BORROWER, key="decline-2")
    assert (again.status_code, again.json()["error"]) == (409, "state_conflict")
