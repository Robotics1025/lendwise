"""Accounts and sign-in over HTTP (docs/api/mvp-contract.md "Accounts"), composed like the dev
app: bearer sessions for borrowers, development headers for staff only."""

from __future__ import annotations

import re
from collections.abc import Callable, Iterator
from datetime import timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.identity.application.ports import PhoneIdentity, PhoneTokenVerifier, UnitOfWork
from lending.identity.application.service import IdentityService
from lending.identity.infrastructure.fake_sms import InMemoryPhoneTokenVerifier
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
from tests.support import (
    ONBOARDING_CONSENTS,
    ONBOARDING_PROFILE,
    FixedClock,
    make_origination_service,
)
from tests.support_kyc import make_verification_service, submit_identity

from .conftest import PASSWORD, fast_hasher, last_code, settings

TOKEN_FORMAT = re.compile(r"^[A-Za-z0-9_-]{16,256}$")
ME_FIELDS = {
    "id",
    "roles",
    "email",
    "email_verified",
    "display_name",
    "mobile_money_number",
    "phone_number",
    "marketing_opt_in",
    "credit_profile_completed",
    "onboarding_completed",
    "identity_status",
    "profile",
    "avatar_version",
}
OFFICER = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "admin"}
DEV_BORROWER = {"X-Dev-Actor-Id": "borrower-1", "X-Dev-Actor-Roles": "borrower"}
ONBOARDING = {
    "full_name": "Amina Nakato",
    "mobile_money_number": "256772123456",
    "consents": ONBOARDING_CONSENTS,
    "profile": ONBOARDING_PROFILE,
}


# Email borrowers prove their payout phone before applying (ADR 0022); tests do it by fake SMS.
FAKE_PHONE = InMemoryPhoneTokenVerifier()


def build_client(
    uow: Callable[[], UnitOfWork],
    clock: FixedClock,
    mailbox: InMemoryEmailSender,
    personal_loan_v1: ProductTerms,
    google: Any,
    phone: PhoneTokenVerifier | None = FAKE_PHONE,
) -> TestClient:
    identity = IdentityService(
        uow_factory=uow,
        clock=clock,
        hasher=fast_hasher(),
        email=mailbox,
        settings=settings(),
        google=google,
        phone=phone,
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


def signed_in(
    client: TestClient, mailbox: InMemoryEmailSender, email: str = "amina@example.com"
) -> dict[str, Any]:
    """All three sign-up steps over HTTP: email, the emailed code, a password."""
    assert client.post("/v1/auth/signup", json={"email": email}).json() == {
        "status": "verification_sent"
    }
    response = client.post(
        "/v1/auth/verify-email-code", json={"email": email, "code": last_code(mailbox)}
    )
    assert response.status_code == 200, response.text
    session: dict[str, Any] = response.json()
    password = client.post("/v1/me/password", json={"password": PASSWORD}, headers=bearer(session))
    assert password.status_code == 200, password.text
    return session


def bearer(session: dict[str, Any]) -> dict[str, str]:
    return {"Authorization": f"Bearer {session['token']}"}


def test_phone_verification_permissions_and_configuration(
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
    mailbox: InMemoryEmailSender,
    personal_loan_v1: ProductTerms,
    google: Any,
) -> None:
    with build_client(identity_uow, clock, mailbox, personal_loan_v1, google, None) as client:
        _phone_verification_unconfigured(client, mailbox)


def _phone_verification_unconfigured(client: TestClient, mailbox: InMemoryEmailSender) -> None:
    for method in (client.get, client.post):
        kwargs: dict[str, Any] = {"json": {"id_token": "test"}} if method == client.post else {}
        assert method("/v1/me/phone-verification", **kwargs).status_code == 401
        assert method("/v1/me/phone-verification", headers=OFFICER, **kwargs).status_code == 403
    headers = bearer(signed_in(client, mailbox))
    assert client.get("/v1/me/phone-verification", headers=headers).json() == {
        "phone_number": None,
        "verified_at": None,
    }
    assert (
        client.post(
            "/v1/me/phone-verification", headers=headers, json={"id_token": "test"}
        ).status_code
        == 503
    )


def test_phone_verification_persists_and_is_invalidated_by_profile_change(
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
    mailbox: InMemoryEmailSender,
    personal_loan_v1: ProductTerms,
    google: Any,
) -> None:
    class Phone:
        def verify(self, id_token: str) -> PhoneIdentity:
            assert id_token == "verified-phone-token"
            return PhoneIdentity(subject="phone-user", phone_number="+256772123456")

    with build_client(identity_uow, clock, mailbox, personal_loan_v1, google, Phone()) as client:
        headers = bearer(signed_in(client, mailbox))
        body = {"id_token": "verified-phone-token"}
        assert (
            client.post("/v1/me/phone-verification", json=body, headers=headers).status_code == 422
        )
        assert client.post("/v1/me/onboarding", json=ONBOARDING, headers=headers).status_code == 200
        response = client.post("/v1/me/phone-verification", json=body, headers=headers)
        assert response.status_code == 200, response.text
        assert response.json()["phone_number"] == "+256772123456"
        assert client.get("/v1/me/phone-verification", headers=headers).json() == response.json()
        other_headers = bearer(signed_in(client, mailbox, "other@example.com"))
        assert (
            client.get("/v1/me/phone-verification", headers=other_headers).json()["verified_at"]
            is None
        )
        changed = {**ONBOARDING, "mobile_money_number": "256772123457"}
        assert client.post("/v1/me/onboarding", json=changed, headers=headers).status_code == 200
        assert (
            client.get("/v1/me/phone-verification", headers=headers).json()["verified_at"] is None
        )
        assert (
            client.post("/v1/me/phone-verification", json=body, headers=headers).status_code == 422
        )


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
        "phone_number": None,
        "marketing_opt_in": False,
        "credit_profile_completed": False,
        "onboarding_completed": False,
        "identity_status": "not_started",
        "profile": None,
        "avatar_version": None,
    }


def test_signup_answer_is_identical_for_new_and_existing_emails(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    signed_in(client, mailbox)
    existing = client.post("/v1/auth/signup", json={"email": "amina@example.com"})
    new = client.post("/v1/auth/signup", json={"email": "new@example.com"})
    assert (existing.status_code, existing.json()) == (new.status_code, new.json())
    assert existing.json() == {"status": "verification_sent"} and existing.status_code == 202
    assert mailbox.sent[-2].subject == "You already have an account"


@pytest.mark.parametrize(
    "body",
    [
        {"email": "amina@example.com", "password": PASSWORD},  # the password moved to step 3
        {},
        {"email": 12},
        {"email": ""},
    ],
)
def test_signup_takes_only_an_email(client: TestClient, body: dict[str, Any]) -> None:
    assert client.post("/v1/auth/signup", json=body).status_code == 422


def test_signup_with_a_bad_email_is_422_with_detail(client: TestClient) -> None:
    response = client.post("/v1/auth/signup", json={"email": "not an email"})
    assert response.status_code == 422
    assert "valid email" in response.json()["detail"]


def test_verify_email_code_returns_a_session(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    client.post("/v1/auth/signup", json={"email": "amina@example.com"})
    body = {"email": "amina@example.com", "code": last_code(mailbox)}

    response = client.post("/v1/auth/verify-email-code", json=body)

    assert response.status_code == 200
    session = response.json()
    assert set(session) == {"token", "expires_at", "me"} and set(session["me"]) == ME_FIELDS
    assert session["me"]["email_verified"] is True
    assert client.get("/v1/me", headers=bearer(session)).json() == session["me"]
    again = client.post("/v1/auth/verify-email-code", json=body)
    assert again.status_code == 422
    assert again.json() == {
        "error": "invalid_or_expired_code",
        "detail": "That code is wrong or has expired.",
    }


def test_wrong_unknown_and_exhausted_codes_get_one_answer(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    client.post("/v1/auth/signup", json={"email": "amina@example.com"})
    code = last_code(mailbox)
    bad = f"{(int(code) + 1) % 1_000_000:06d}"
    expected = (
        422,
        {"error": "invalid_or_expired_code", "detail": "That code is wrong or has expired."},
    )

    unknown = client.post(
        "/v1/auth/verify-email-code", json={"email": "nobody@example.com", "code": code}
    )
    assert (unknown.status_code, unknown.json()) == expected
    for _ in range(5):
        wrong = client.post(
            "/v1/auth/verify-email-code", json={"email": "amina@example.com", "code": bad}
        )
        assert (wrong.status_code, wrong.json()) == expected
    dead = client.post(
        "/v1/auth/verify-email-code", json={"email": "amina@example.com", "code": code}
    )
    assert (dead.status_code, dead.json()) == expected


@pytest.mark.parametrize("code", ["12345", "1234567", "12345a", " 123456", 123456, None])
def test_a_code_must_be_exactly_6_digits(client: TestClient, code: Any) -> None:
    response = client.post(
        "/v1/auth/verify-email-code", json={"email": "amina@example.com", "code": code}
    )
    assert response.status_code == 422


def test_resend_sends_a_fresh_code(
    client: TestClient, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    client.post("/v1/auth/signup", json={"email": "amina@example.com"})
    clock.current += timedelta(seconds=60)
    resend = client.post("/v1/auth/resend-verification", json={"email": "amina@example.com"})
    assert (resend.status_code, resend.json()) == (202, {"status": "verification_sent"})
    assert len(mailbox.sent) == 2
    body = {"email": "amina@example.com", "code": last_code(mailbox)}
    assert client.post("/v1/auth/verify-email-code", json=body).status_code == 200


def test_set_password(client: TestClient, mailbox: InMemoryEmailSender) -> None:
    client.post("/v1/auth/signup", json={"email": "amina@example.com"})
    session = client.post(
        "/v1/auth/verify-email-code",
        json={"email": "amina@example.com", "code": last_code(mailbox)},
    ).json()
    headers = bearer(session)
    credentials = {"email": "amina@example.com", "password": PASSWORD}
    no_password = client.post("/v1/auth/login", json=credentials)
    assert (no_password.status_code, no_password.json()["error"]) == (401, "invalid_credentials")

    short = client.post("/v1/me/password", json={"password": "short"}, headers=headers)
    assert short.status_code == 422 and "10 to 128" in short.json()["detail"]
    done = client.post("/v1/me/password", json={"password": PASSWORD}, headers=headers)
    assert done.status_code == 200 and set(done.json()) == ME_FIELDS
    assert done.json()["id"] == session["me"]["id"]
    again = client.post("/v1/me/password", json={"password": "another long one"}, headers=headers)
    assert (again.status_code, again.json()["error"]) == (409, "password_already_set")
    assert client.post("/v1/auth/login", json=credentials).status_code == 200


def test_fifth_wrong_password_returns_429_login_locked(
    client: TestClient, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    signed_in(client, mailbox)
    wrong = {"email": "amina@example.com", "password": "wrong password!!"}
    for _ in range(4):
        response = client.post("/v1/auth/login", json=wrong)
        assert (response.status_code, response.json()["error"]) == (401, "invalid_credentials")
    locked = client.post("/v1/auth/login", json=wrong)
    assert (locked.status_code, locked.json()["error"]) == (429, "login_locked")
    blocked = client.post(
        "/v1/auth/login", json={"email": "amina@example.com", "password": PASSWORD}
    )
    assert (blocked.status_code, blocked.json()["error"]) == (429, "login_locked")
    clock.current += timedelta(minutes=15)
    assert (
        client.post(
            "/v1/auth/login", json={"email": "amina@example.com", "password": PASSWORD}
        ).status_code
        == 200
    )


@pytest.mark.parametrize(
    "body", [{}, {"password": 1234567890}, {"password": PASSWORD, "current": "x"}]
)
def test_set_password_validates_the_body(
    client: TestClient, mailbox: InMemoryEmailSender, body: dict[str, Any]
) -> None:
    client.post("/v1/auth/signup", json={"email": "amina@example.com"})
    session = client.post(
        "/v1/auth/verify-email-code",
        json={"email": "amina@example.com", "code": last_code(mailbox)},
    ).json()
    assert client.post("/v1/me/password", json=body, headers=bearer(session)).status_code == 422


def test_set_password_needs_a_borrower_session(client: TestClient) -> None:
    body = {"password": PASSWORD}
    unauthenticated = client.post("/v1/me/password", json=body)
    assert (unauthenticated.status_code, unauthenticated.json()["error"]) == (
        401,
        "authentication_required",
    )
    assert client.post("/v1/me/password", json=body, headers=OFFICER).status_code == 403


def test_error_codes(client: TestClient, mailbox: InMemoryEmailSender) -> None:
    bad_token = client.post("/v1/auth/verify-email", json={"token": "nope-nope-nope-nope"})
    assert (bad_token.status_code, bad_token.json()["error"]) == (422, "invalid_or_expired_token")

    client.post("/v1/auth/signup", json={"email": "amina@example.com"})
    unverified = client.post(
        "/v1/auth/login", json={"email": "amina@example.com", "password": PASSWORD}
    )
    assert (unverified.status_code, unverified.json()["error"]) == (401, "invalid_credentials")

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
    assert done.json()["profile"] == {
        **ONBOARDING_PROFILE,
        "gender": None,
        "home_latitude": None,
        "home_longitude": None,
    }


def test_me_has_no_profile_until_onboarded(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    headers = bearer(signed_in(client, mailbox))
    me = client.get("/v1/me", headers=headers).json()
    assert (me["onboarding_completed"], me["profile"]) == (False, None)


def test_onboarding_profile_is_normalised(client: TestClient, mailbox: InMemoryEmailSender) -> None:
    headers = bearer(signed_in(client, mailbox))
    profile = {
        **ONBOARDING_PROFILE,
        "district": "  kampala ",
        "employer": "   ",
        "employment_status": "self_employed",
        "income_source": "business",
        "monthly_income": "0",
    }
    response = client.post(
        "/v1/me/onboarding", json={**ONBOARDING, "profile": profile}, headers=headers
    )
    assert response.status_code == 200, response.text
    body = response.json()["profile"]
    assert (body["district"], body["employer"], body["monthly_income"]) == (
        "KAMPALA",
        None,
        "0",
    )
    assert (body["employment_status"], body["income_source"]) == ("self_employed", "business")


def _profile(**changes: Any) -> dict[str, Any]:
    return {**ONBOARDING, "profile": {**ONBOARDING_PROFILE, **changes}}


def _consents(**changes: Any) -> dict[str, Any]:
    return {**ONBOARDING, "consents": {**ONBOARDING_CONSENTS, **changes}}


@pytest.mark.parametrize(
    ("body", "detail"),
    [
        (_profile(monthly_income="1200000.50"), "whole number of shillings"),
        (_profile(monthly_income="-5"), "whole number of shillings"),
        (_profile(monthly_income="1000000001"), "between 0 and 1000000000"),
        (_profile(nationality="U"), "nationality must be Ugandan"),
        (_profile(district="Atlantis"), "Choose your district from the list."),
        (_profile(address="Kira\u0000"), "address contains a character that is not allowed"),
        ({**ONBOARDING, "full_name": "Amina 99"}, "full_name may contain only letters"),
        ({**ONBOARDING, "mobile_money_number": "0712123456"}, "only MTN and Airtel"),
        (_profile(address="x" * 201), "address must be 2 to 200"),
        (_consents(accurate_information=False), "accurate_information is required"),
        (_consents(identity_verification=False), "identity_verification is required"),
    ],
)
def test_onboarding_domain_rules_are_422_with_detail(
    client: TestClient, mailbox: InMemoryEmailSender, body: dict[str, Any], detail: str
) -> None:
    headers = bearer(signed_in(client, mailbox))
    response = client.post("/v1/me/onboarding", json=body, headers=headers)
    assert response.status_code == 422
    assert detail in response.json()["detail"]
    assert client.get("/v1/me", headers=headers).json()["onboarding_completed"] is False


@pytest.mark.parametrize(
    "body",
    [
        {**ONBOARDING, "mobile_money_number": 256772123456},
        {**ONBOARDING, "full_name": "A"},
        {k: v for k, v in ONBOARDING.items() if k != "consents"},
        {k: v for k, v in ONBOARDING.items() if k != "profile"},
        _profile(employment_status="retired"),
        _profile(income_source="lottery"),
        _profile(monthly_income=1200000),
        _profile(unexpected="field"),
        {**ONBOARDING, "consents": {**ONBOARDING_CONSENTS, "identity_verification": None}},
        {
            **ONBOARDING,
            "consents": {
                k: v for k, v in ONBOARDING_CONSENTS.items() if k != "accurate_information"
            },
        },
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


def test_onboarding_accepts_gender_without_work_or_income(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    headers = bearer(signed_in(client, mailbox))
    profile = {
        "nationality": "Ugandan",
        "district": "KAMPALA",
        "address": "Kololo",
        "gender": "female",
    }
    response = client.post(
        "/v1/me/onboarding", json={**ONBOARDING, "profile": profile}, headers=headers
    )
    assert response.status_code == 200, response.text
    saved = client.get("/v1/me", headers=headers).json()["profile"]
    assert saved["gender"] == "female"
    assert saved["monthly_income"] is None
