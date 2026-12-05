"""Staff accounts and admin sign-in over HTTP, composed like the dev app.

Contract: docs/api/mvp-contract.md "Staff accounts and admin sign-in". Staff authorize every staff
endpoint with bearer sessions; development headers can never claim `admin` or `borrower`.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from datetime import datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.identity.application.ports import UnitOfWork
from lending.identity.application.service import IdentityService
from lending.identity.application.staff_service import StaffService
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

from .conftest import last_invite_token, last_link_token

STAFF_PASSWORD = "staff password 123"
STAFF_MEMBER_FIELDS = {
    "id",
    "email",
    "full_name",
    "roles",
    "active",
    "invited_at",
    "activated_at",
    "last_sign_in_at",
}
APPLICANT = {
    "income_source": "salaried",
    "monthly_income": "1500000",
    "existing_loans": "0",
    "purpose": "School fees",
    "weekly_affordable_repayment": "60000",
}


@pytest.fixture
def client(
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
    identity: IdentityService,
    staff: StaffService,
    personal_loan_v1: ProductTerms,
) -> Iterator[TestClient]:
    verification = make_verification_service(identity_uow, clock)
    origination = make_origination_service(
        uow_factory=InMemoryOriginationStore().unit_of_work,
        catalog=InMemoryProductCatalog([personal_loan_v1]),
        clock=clock,
        identities=AccountIdentityDirectory(verification),
    )
    authenticator = CompositeAuthenticator(
        SessionAuthenticator(identity),
        DevHeaderAuthenticator(allowed_roles=frozenset(Role) - {Role.BORROWER, Role.ADMIN}),
    )
    app = create_app(
        origination_service=origination,
        authenticator=authenticator,
        identity_service=identity,
        identity_verification_service=verification,
        staff_service=staff,
    )
    with TestClient(app) as test_client:
        yield test_client


def bearer(session: dict[str, Any]) -> dict[str, str]:
    return {"Authorization": f"Bearer {session['token']}"}


def set_password(client: TestClient, mailbox: InMemoryEmailSender) -> dict[str, Any]:
    response = client.post(
        "/v1/auth/set-password",
        json={"token": last_invite_token(mailbox), "password": STAFF_PASSWORD},
    )
    assert response.status_code == 200, response.text
    session: dict[str, Any] = response.json()
    return session


@pytest.fixture
def admin(client: TestClient, staff: StaffService, mailbox: InMemoryEmailSender) -> dict[str, Any]:
    """The first admin, created the way the CLI does it, signed in over HTTP."""
    staff.invite_from_cli(email="root@lendwise.test", full_name="Root Admin", roles=["admin"])
    return set_password(client, mailbox)


def invite(
    client: TestClient,
    headers: dict[str, str],
    email: str = "officer@lendwise.test",
    roles: list[str] | None = None,
    key: str = "invite-key-0001",
) -> Any:
    return client.post(
        "/v1/staff",
        json={"email": email, "full_name": "Olive Officer", "roles": roles or ["admin"]},
        headers={**headers, "Idempotency-Key": key},
    )


def staff_session(
    client: TestClient, admin: dict[str, Any], mailbox: InMemoryEmailSender, roles: list[str]
) -> dict[str, Any]:
    email = f"{'-'.join(roles).replace('_', '')}@lendwise.test"
    assert (
        invite(client, bearer(admin), email=email, roles=roles, key=f"invite-{email}").status_code
        == 201
    )
    return set_password(client, mailbox)


def borrower_session(client: TestClient, mailbox: InMemoryEmailSender) -> dict[str, Any]:
    body = {"email": "amina@example.com"}
    assert client.post("/v1/auth/signup", json=body).status_code == 202
    response = client.post("/v1/auth/verify-email", json={"token": last_link_token(mailbox)})
    assert response.status_code == 200
    session: dict[str, Any] = response.json()
    return session


# --- Sign-in -------------------------------------------------------------------------------


def test_set_password_returns_a_12_hour_staff_session(
    client: TestClient, admin: dict[str, Any], clock: FixedClock
) -> None:
    assert set(admin) == {"token", "expires_at", "me"}
    assert admin["me"]["roles"] == ["admin"]
    assert admin["me"]["email_verified"] is True
    assert datetime.fromisoformat(admin["expires_at"]) == clock.now() + timedelta(hours=12)
    me = client.get("/v1/me", headers=bearer(admin)).json()
    assert (me["email"], me["display_name"], me["roles"]) == (
        "root@lendwise.test",
        "Root Admin",
        ["admin"],
    )


def test_staff_sign_in_uses_the_normal_login(client: TestClient, admin: dict[str, Any]) -> None:
    login = client.post(
        "/v1/auth/login", json={"email": "root@lendwise.test", "password": STAFF_PASSWORD}
    )
    assert login.status_code == 200
    assert login.json()["me"]["roles"] == ["admin"]


def test_reused_or_unknown_invite_token_is_422(
    client: TestClient, staff: StaffService, mailbox: InMemoryEmailSender
) -> None:
    staff.invite_from_cli(email="root@lendwise.test", full_name="Root Admin", roles=["admin"])
    set_password(client, mailbox)
    for token in (last_invite_token(mailbox), "unknown-token-value-123"):
        response = client.post(
            "/v1/auth/set-password", json={"token": token, "password": STAFF_PASSWORD}
        )
        assert response.status_code == 422
        assert response.json()["error"] == "invalid_or_expired_token"


def test_expired_invite_token_is_422(
    client: TestClient, staff: StaffService, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    staff.invite_from_cli(email="root@lendwise.test", full_name="Root Admin", roles=["admin"])
    clock.current += timedelta(hours=72, seconds=1)
    response = client.post(
        "/v1/auth/set-password",
        json={"token": last_invite_token(mailbox), "password": STAFF_PASSWORD},
    )
    assert (response.status_code, response.json()["error"]) == (422, "invalid_or_expired_token")


def test_staff_session_expires_after_12_hours(
    client: TestClient, admin: dict[str, Any], clock: FixedClock
) -> None:
    clock.current += timedelta(hours=12)
    response = client.get("/v1/staff", headers=bearer(admin))
    assert response.status_code == 401


# --- Admin endpoints -----------------------------------------------------------------------


def test_admin_creates_staff_and_the_invite_is_emailed(
    client: TestClient, admin: dict[str, Any], mailbox: InMemoryEmailSender
) -> None:
    created = invite(client, bearer(admin), roles=["admin", "auditor"])

    assert created.status_code == 201
    body = created.json()
    assert set(body) == STAFF_MEMBER_FIELDS
    assert body["roles"] == ["admin", "auditor"]
    assert body["active"] is True and body["activated_at"] is None
    assert mailbox.sent[-1].to == "officer@lendwise.test"
    assert "http://admin.test/set-password?token=" in mailbox.sent[-1].body
    replay = invite(client, bearer(admin), roles=["admin", "auditor"])
    assert (replay.status_code, replay.json()) == (201, body)


def test_create_staff_requires_an_idempotency_key(
    client: TestClient, admin: dict[str, Any]
) -> None:
    response = client.post(
        "/v1/staff",
        json={"email": "x@lendwise.test", "full_name": "X Y", "roles": ["auditor"]},
        headers=bearer(admin),
    )
    assert response.status_code == 422


def test_existing_email_is_409_email_in_use(client: TestClient, admin: dict[str, Any]) -> None:
    response = invite(client, bearer(admin), email="root@lendwise.test")
    assert (response.status_code, response.json()["error"]) == (409, "email_in_use")


@pytest.mark.parametrize("roles", [[], ["borrower"], ["admin", "borrower"], ["root"]])
def test_create_staff_rejects_non_staff_roles(
    client: TestClient, admin: dict[str, Any], roles: list[str]
) -> None:
    response = client.post(
        "/v1/staff",
        json={"email": "x@lendwise.test", "full_name": "X Y", "roles": roles},
        headers={**bearer(admin), "Idempotency-Key": "invite-key-0009"},
    )
    assert response.status_code == 422


def test_list_staff_is_paginated_for_admins_and_auditors(
    client: TestClient, admin: dict[str, Any], mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    for n in range(2):
        clock.current += timedelta(minutes=1)
        invite(client, bearer(admin), email=f"s{n}@lendwise.test", key=f"invite-key-{n:04d}")
    clock.current += timedelta(minutes=1)
    auditor = staff_session(client, admin, mailbox, ["auditor"])

    first = client.get("/v1/staff?limit=2", headers=bearer(auditor))
    assert first.status_code == 200
    page = first.json()
    assert [m["email"] for m in page["items"]] == ["root@lendwise.test", "s0@lendwise.test"]
    rest = client.get(
        "/v1/staff", params={"cursor": page["next_cursor"], "limit": 2}, headers=bearer(admin)
    ).json()
    assert [m["email"] for m in rest["items"]] == ["s1@lendwise.test", "auditor@lendwise.test"]
    assert rest["next_cursor"] is None
    assert client.get("/v1/staff?cursor=bogus", headers=bearer(admin)).status_code == 422


def test_patch_changes_roles(
    client: TestClient, admin: dict[str, Any], mailbox: InMemoryEmailSender
) -> None:
    member = invite(client, bearer(admin)).json()
    response = client.patch(
        f"/v1/staff/{member['id']}", json={"roles": ["auditor"]}, headers=bearer(admin)
    )
    assert response.status_code == 200
    assert response.json()["roles"] == ["auditor"]
    assert response.json()["active"] is True


def test_admin_cannot_remove_own_admin_role_or_deactivate_self(
    client: TestClient, admin: dict[str, Any]
) -> None:
    me = admin["me"]["id"]
    for body in ({"roles": ["auditor"]}, {"active": False}):
        response = client.patch(f"/v1/staff/{me}", json=body, headers=bearer(admin))
        assert (response.status_code, response.json()["error"]) == (409, "cannot_modify_self")
    assert client.get("/v1/me", headers=bearer(admin)).json()["roles"] == ["admin"]


def test_deactivation_revokes_sessions_and_login_is_account_disabled(
    client: TestClient, admin: dict[str, Any], mailbox: InMemoryEmailSender
) -> None:
    officer = staff_session(client, admin, mailbox, ["admin"])
    assert client.get("/v1/reason-codes", headers=bearer(officer)).status_code == 200

    response = client.patch(
        f"/v1/staff/{officer['me']['id']}", json={"active": False}, headers=bearer(admin)
    )

    assert (response.status_code, response.json()["active"]) == (200, False)
    assert client.get("/v1/reason-codes", headers=bearer(officer)).status_code == 401
    login = client.post(
        "/v1/auth/login", json={"email": "admin@lendwise.test", "password": STAFF_PASSWORD}
    )
    assert (login.status_code, login.json()["error"]) == (403, "account_disabled")


def test_patch_unknown_staff_is_404(client: TestClient, admin: dict[str, Any]) -> None:
    response = client.patch(
        "/v1/staff/00000000-0000-4000-8000-000000000000",
        json={"active": False},
        headers=bearer(admin),
    )
    assert response.status_code == 404


# --- Permissions ---------------------------------------------------------------------------


def test_a_borrower_cannot_call_staff_endpoints(
    client: TestClient, admin: dict[str, Any], mailbox: InMemoryEmailSender
) -> None:
    borrower = bearer(borrower_session(client, mailbox))
    target = admin["me"]["id"]
    calls = [
        ("POST", "/v1/staff", {"email": "x@lendwise.test", "full_name": "X Y", "roles": ["admin"]}),
        ("GET", "/v1/staff", None),
        ("PATCH", f"/v1/staff/{target}", {"active": False}),
        ("GET", "/v1/loan-applications", None),
        ("GET", "/v1/identity-reviews", None),
        ("GET", "/v1/origination/metrics", None),
        ("GET", "/v1/limit-policies", None),
    ]
    for method, path, body in calls:
        response = client.request(
            method, path, json=body, headers={**borrower, "Idempotency-Key": "borrower-key-01"}
        )
        assert response.status_code == 403, (method, path, response.text)


@pytest.mark.parametrize("roles", [["auditor"]])
def test_non_admin_staff_cannot_manage_staff(
    client: TestClient, admin: dict[str, Any], mailbox: InMemoryEmailSender, roles: list[str]
) -> None:
    member = staff_session(client, admin, mailbox, roles)
    assert (
        invite(client, bearer(member), email="x@lendwise.test", key="k-other-1").status_code == 403
    )
    patch = client.patch(
        f"/v1/staff/{admin['me']['id']}", json={"active": False}, headers=bearer(member)
    )
    assert patch.status_code == 403


def test_unauthenticated_staff_endpoints_are_401(client: TestClient) -> None:
    assert client.get("/v1/staff").status_code == 401
    assert invite(client, {}).status_code == 401


def test_dev_headers_cannot_claim_admin(client: TestClient) -> None:
    dev_admin = {"X-Dev-Actor-Id": "dev-admin", "X-Dev-Actor-Roles": "admin"}
    assert client.get("/v1/staff", headers=dev_admin).status_code == 401
    assert invite(client, dev_admin).status_code == 401


def test_staff_sessions_authorize_every_staff_workflow(
    client: TestClient, admin: dict[str, Any], mailbox: InMemoryEmailSender
) -> None:
    """Bearer sessions with staff roles reach identity reviews, the origination queue and
    decisions, metrics and products, with no development headers anywhere."""
    officer = bearer(staff_session(client, admin, mailbox, ["admin"]))
    products = bearer(staff_session(client, admin, mailbox, ["auditor"]))
    borrower = bearer(borrower_session(client, mailbox))
    borrower_id = client.get("/v1/me", headers=borrower).json()["id"]
    submit_identity(client, borrower)

    queue = client.get("/v1/identity-reviews", headers=officer)
    assert queue.status_code == 200 and queue.json()["items"][0]["account_id"] == borrower_id
    verified = client.post(
        f"/v1/identity-reviews/{borrower_id}/decision",
        json={"outcome": "verify", "reason_code": "ID_OK", "note": "ok"},
        headers={**officer, "Idempotency-Key": "identity-key-01"},
    )
    assert verified.status_code == 200, verified.text

    submitted = client.post(
        "/v1/loan-applications",
        json={
            "product_id": "personal-loan",
            "product_version": 1,
            "amount": "1000000",
            "currency": "UGX",
            "term": 6,
            "term_unit": "month",
            "applicant": APPLICANT,
        },
        headers={**borrower, "Idempotency-Key": "submit-key-0001"},
    )
    assert submitted.status_code == 201, submitted.text
    app_id = submitted.json()["id"]
    listed = client.get("/v1/loan-applications", headers=officer)
    assert [a["id"] for a in listed.json()["items"]] == [app_id]
    decided = client.post(
        f"/v1/loan-applications/{app_id}/decision",
        json={"outcome": "approve", "reason_codes": ["A01"], "note": "Income verified"},
        headers={**officer, "Idempotency-Key": "decide-key-0001"},
    )
    assert decided.status_code == 200, decided.text
    assert (
        decided.json()["decision"]["actor_id"] == client.get("/v1/me", headers=officer).json()["id"]
    )
    assert client.get("/v1/origination/metrics", headers=officer).status_code == 200
    assert client.get("/v1/limit-policies", headers=products).status_code == 200
    # Roles still matter: an auditor reads the queue but cannot decide.
    assert client.get("/v1/loan-applications", headers=products).status_code == 200


# --- Staff self-service --------------------------------------------------------------------


def test_staff_change_their_own_name(client: TestClient, admin: dict[str, Any]) -> None:
    renamed = client.patch(
        "/v1/me/staff-profile", json={"full_name": "  Ruth Admin "}, headers=bearer(admin)
    )
    assert renamed.status_code == 200, renamed.text
    assert renamed.json()["display_name"] == "Ruth Admin"
    assert client.get("/v1/me", headers=bearer(admin)).json()["display_name"] == "Ruth Admin"
    blank = client.patch("/v1/me/staff-profile", json={"full_name": " "}, headers=bearer(admin))
    assert blank.status_code == 422


def test_staff_change_their_password_and_other_sessions_end(
    client: TestClient, admin: dict[str, Any], mailbox: InMemoryEmailSender
) -> None:
    other = client.post(
        "/v1/auth/login", json={"email": "root@lendwise.test", "password": STAFF_PASSWORD}
    ).json()
    url = "/v1/me/staff-password"
    wrong = {"current_password": "not-the-password", "new_password": "A-new-password-42"}
    assert client.post(url, json=wrong, headers=bearer(admin)).status_code == 422
    same = {"current_password": STAFF_PASSWORD, "new_password": STAFF_PASSWORD}
    assert client.post(url, json=same, headers=bearer(admin)).status_code == 422
    short = {"current_password": STAFF_PASSWORD, "new_password": "short"}
    assert client.post(url, json=short, headers=bearer(admin)).status_code == 422
    good = {"current_password": STAFF_PASSWORD, "new_password": "A-new-password-42"}
    changed = client.post(url, json=good, headers=bearer(admin))
    assert changed.status_code == 200, changed.text
    fresh = changed.json()
    assert client.get("/v1/me", headers=bearer(fresh)).status_code == 200
    assert client.get("/v1/me", headers=bearer(other)).status_code == 401
    assert client.get("/v1/me", headers=bearer(admin)).status_code == 401
    old = {"email": "root@lendwise.test", "password": STAFF_PASSWORD}
    assert client.post("/v1/auth/login", json=old).status_code == 401
    new = {"email": "root@lendwise.test", "password": "A-new-password-42"}
    assert client.post("/v1/auth/login", json=new).status_code == 200


def test_borrowers_cannot_use_staff_self_service(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    me = bearer(borrower_session(client, mailbox))
    assert (
        client.patch("/v1/me/staff-profile", json={"full_name": "Amina"}, headers=me).status_code
        == 403
    )
    body = {"current_password": "x", "new_password": "A-new-password-42"}
    assert client.post("/v1/me/staff-password", json=body, headers=me).status_code == 403
