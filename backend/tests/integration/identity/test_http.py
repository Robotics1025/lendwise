"""Accounts and sign-in over HTTP (docs/api/mvp-contract.md "Accounts"), composed like the dev
app: bearer sessions for borrowers, development headers for staff only."""

from __future__ import annotations

import re
from collections.abc import Callable, Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.identity.application.ports import UnitOfWork
from lending.identity.application.service import IdentityService
from lending.identity.infrastructure.mail import InMemoryEmailSender
from lending.main import AccountIdentityDirectory, create_app
from lending.origination.domain.loan_application import ProductTerms
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
)
from lending.shared.application.security import Role
from lending.shared.presentation.auth import (
    CompositeAuthenticator,
    DevHeaderAuthenticator,
    SessionAuthenticator,
)
from tests.support import FixedClock, make_origination_service
from tests.support_kyc import make_verification_service, submit_identity

from .conftest import PASSWORD, fast_hasher, last_link_token, settings

TOKEN_FORMAT = re.compile(r"^[A-Za-z0-9_-]{16,256}$")
ME_FIELDS = {
    "id",
    "roles",
    "email",
    "email_verified",
    "display_name",
    "mobile_money_number",
    "onboarding_completed",
    "identity_status",
}
OFFICER = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "loan_officer"}
DEV_BORROWER = {"X-Dev-Actor-Id": "borrower-1", "X-Dev-Actor-Roles": "borrower"}
ONBOARDING = {
    "full_name": "Amina Nakato",
    "mobile_money_number": "256772123456",
    "consents": {"privacy_notice": True, "credit_reference_check": True, "marketing": False},
}


def build_client(
    uow: Callable[[], UnitOfWork],
    clock: FixedClock,
    mailbox: InMemoryEmailSender,
    personal_loan_v1: ProductTerms,
    google: Any,
) -> TestClient:
    identity = IdentityService(
        uow_factory=uow,
        clock=clock,
        hasher=fast_hasher(),
        email=mailbox,
        settings=settings(),
        google=google,
    )
    verification = make_verification_service(uow, clock)
    origination = make_origination_service(
        uow_factory=InMemoryOriginationStore().unit_of_work,
        catalog=InMemoryProductCatalog([personal_loan_v1]),
        clock=clock,
        identities=AccountIdentityDirectory(verification),
    )
    authenticator = CompositeAuthenticator(
        SessionAuthenticator(identity),
        DevHeaderAuthenticator(allowed_roles=frozenset(Role) - {Role.BORROWER}),
    )
    app = create_app(
        origination_service=origination,
        authenticator=authenticator,
        identity_service=identity,
        identity_verification_service=verification,
    )
    return TestClient(app)


@pytest.fixture
def client(
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
    mailbox: InMemoryEmailSender,
    personal_loan_v1: ProductTerms,
    google: Any,
) -> Iterator[TestClient]:
    with build_client(identity_uow, clock, mailbox, personal_loan_v1, google) as test_client:
        yield test_client


def signed_in(client: TestClient, mailbox: InMemoryEmailSender) -> dict[str, Any]:
    assert client.post(
        "/v1/auth/signup", json={"email": "amina@example.com", "password": PASSWORD}
    ).json() == {"status": "verification_sent"}
    response = client.post("/v1/auth/verify-email", json={"token": last_link_token(mailbox)})
    assert response.status_code == 200
    session: dict[str, Any] = response.json()
    return session


def bearer(session: dict[str, Any]) -> dict[str, str]:
    return {"Authorization": f"Bearer {session['token']}"}


def test_session_shape_and_me(client: TestClient, mailbox: InMemoryEmailSender) -> None:
    session = signed_in(client, mailbox)

    assert set(session) == {"token", "expires_at", "me"}
    assert TOKEN_FORMAT.fullmatch(session["token"])
    assert set(session["me"]) == ME_FIELDS
    me = client.get("/v1/me", headers=bearer(session))
    assert me.status_code == 200
    assert me.json() == {
        "id": session["me"]["id"],
        "roles": ["borrower"],
        "email": "amina@example.com",
        "email_verified": True,
        "display_name": None,
        "mobile_money_number": None,
        "onboarding_completed": False,
        "identity_status": "not_started",
    }


def test_signup_answer_is_identical_for_new_and_existing_emails(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    signed_in(client, mailbox)
    body = {"email": "amina@example.com", "password": PASSWORD}
    existing = client.post("/v1/auth/signup", json=body)
    new = client.post("/v1/auth/signup", json={**body, "email": "new@example.com"})
    assert (existing.status_code, existing.json()) == (new.status_code, new.json())
    assert existing.status_code == 202


@pytest.mark.parametrize("password", ["short", "p" * 129])
def test_password_bounds_are_422_with_a_readable_detail(client: TestClient, password: str) -> None:
    response = client.post(
        "/v1/auth/signup", json={"email": "amina@example.com", "password": password}
    )
    assert response.status_code == 422
    assert isinstance(response.json()["detail"], str) and "10 to 128" in response.json()["detail"]


def test_error_codes(client: TestClient, mailbox: InMemoryEmailSender) -> None:
    bad_token = client.post("/v1/auth/verify-email", json={"token": "nope-nope-nope-nope"})
    assert (bad_token.status_code, bad_token.json()["error"]) == (422, "invalid_or_expired_token")

    client.post("/v1/auth/signup", json={"email": "amina@example.com", "password": PASSWORD})
    unverified = client.post(
        "/v1/auth/login", json={"email": "amina@example.com", "password": PASSWORD}
    )
    assert (unverified.status_code, unverified.json()["error"]) == (403, "email_not_verified")

    for email, password in (("amina@example.com", "wrong password"), ("x@example.com", PASSWORD)):
        wrong = client.post("/v1/auth/login", json={"email": email, "password": password})
        assert (wrong.status_code, wrong.json()["error"]) == (401, "invalid_credentials")

    resend = client.post("/v1/auth/resend-verification", json={"email": "who@example.com"})
    assert resend.status_code == 202


def test_numbers_in_credentials_are_rejected(client: TestClient) -> None:
    response = client.post(
        "/v1/auth/login", json={"email": "a@example.com", "password": 1234567890}
    )
    assert response.status_code == 422


def test_login_logout_and_revoked_token(client: TestClient, mailbox: InMemoryEmailSender) -> None:
    signed_in(client, mailbox)
    session = client.post(
        "/v1/auth/login", json={"email": "amina@example.com", "password": PASSWORD}
    ).json()

    assert client.post("/v1/auth/logout", headers=bearer(session)).status_code == 204
    after = client.get("/v1/me", headers=bearer(session))
    assert (after.status_code, after.json()["error"]) == (401, "authentication_required")
    assert client.post("/v1/auth/logout", headers=bearer(session)).status_code == 401
    assert client.post("/v1/auth/logout").status_code == 401


@pytest.mark.parametrize(
    "header", ["Bearer", "Bearer short", "Basic abcdefghijklmnopqrstuvwxyz", "Bearer bad token!"]
)
def test_malformed_authorization_is_401(client: TestClient, header: str) -> None:
    assert client.get("/v1/me", headers={"Authorization": header}).status_code == 401


def test_google_not_configured_is_503(
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
    mailbox: InMemoryEmailSender,
    personal_loan_v1: ProductTerms,
) -> None:
    with build_client(identity_uow, clock, mailbox, personal_loan_v1, None) as test_client:
        response = test_client.post("/v1/auth/google", json={"id_token": "x"})
    assert (response.status_code, response.json()["error"]) == (503, "google_not_configured")


def test_invalid_google_token_is_401(client: TestClient) -> None:
    response = client.post("/v1/auth/google", json={"id_token": "forged"})
    assert (response.status_code, response.json()["error"]) == (401, "invalid_google_token")


# --- Onboarding ----------------------------------------------------------------------------


def test_onboarding(client: TestClient, mailbox: InMemoryEmailSender) -> None:
    headers = bearer(signed_in(client, mailbox))

    refused = client.post(
        "/v1/me/onboarding",
        json={**ONBOARDING, "consents": {**ONBOARDING["consents"], "privacy_notice": False}},
        headers=headers,
    )
    done = client.post("/v1/me/onboarding", json=ONBOARDING, headers=headers)
    again = client.post("/v1/me/onboarding", json=ONBOARDING, headers=headers)

    assert refused.status_code == 422
    assert done.status_code == 200 and set(done.json()) == ME_FIELDS
    assert done.json()["onboarding_completed"] is True
    assert done.json()["mobile_money_number"] == "256772123456"
    assert again.json() == done.json()
    assert client.get("/v1/me", headers=headers).json() == done.json()


@pytest.mark.parametrize(
    "body",
    [
        {**ONBOARDING, "mobile_money_number": 256772123456},
        {**ONBOARDING, "mobile_money_number": "0772123456"},
        {**ONBOARDING, "full_name": "A"},
        {k: v for k, v in ONBOARDING.items() if k != "consents"},
    ],
)
def test_onboarding_validation(
    client: TestClient, mailbox: InMemoryEmailSender, body: dict[str, Any]
) -> None:
    headers = bearer(signed_in(client, mailbox))
    assert client.post("/v1/me/onboarding", json=body, headers=headers).status_code == 422


def test_onboarding_needs_a_borrower_session(client: TestClient) -> None:
    assert client.post("/v1/me/onboarding", json=ONBOARDING).status_code == 401
    assert client.post("/v1/me/onboarding", json=ONBOARDING, headers=OFFICER).status_code == 403


# --- Sessions authorise the rest of the API ------------------------------------------------


def test_borrowers_cannot_use_dev_headers_but_staff_can(client: TestClient) -> None:
    assert client.get("/v1/me", headers=DEV_BORROWER).status_code == 401
    assert client.get("/v1/me", headers=OFFICER).json()["id"] == "officer-1"


def test_bearer_borrower_applies_and_borrower_id_is_the_account_id(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    from tests.integration.origination.test_http_api import submit_body

    session = signed_in(client, mailbox)
    headers = {**bearer(session), "Idempotency-Key": "submit-key-0001"}
    submit_identity(client, bearer(session))

    created = client.post("/v1/loan-applications", json=submit_body(), headers=headers)
    mine = client.get("/v1/me/loan-applications", headers=bearer(session))

    assert created.status_code == 201
    assert created.json()["borrower_id"] == session["me"]["id"]
    assert [item["id"] for item in mine.json()["items"]] == [created.json()["id"]]
    assert client.get("/v1/loan-applications", headers=bearer(session)).status_code == 403
    assert client.get("/v1/reason-codes", headers=bearer(session)).status_code == 403
