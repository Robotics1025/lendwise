"""Password recovery (docs/api/mvp-contract.md "Password recovery"): forgot-password emails a
6-digit code, verify-reset-code trades it for a single-use token, reset-password sets the new
password, signs every device out and signs the caller in. Runs on memory and PostgreSQL."""

from __future__ import annotations

import re
from collections.abc import Callable, Iterator
from datetime import timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.identity.application.errors import InvalidOrExpiredCode, InvalidOrExpiredToken
from lending.identity.application.ports import UnitOfWork
from lending.identity.application.service import IdentityService
from lending.identity.application.staff_service import StaffService
from lending.identity.domain.account import CodePurpose
from lending.identity.infrastructure.mail import InMemoryEmailSender
from lending.origination.domain.loan_application import ProductTerms
from tests.support import FixedClock

from .conftest import PASSWORD, last_code, last_invite_token
from .test_http import ME_FIELDS, TOKEN_FORMAT, bearer, build_client, signed_in

EMAIL = "amina@example.com"
NEW_PASSWORD = "a brand new passphrase"
RESET_CODE = re.compile(r"password reset code is ([0-9]{6})")
SENT = (202, {"status": "reset_code_sent"})
BAD_CODE = (
    422,
    {"error": "invalid_or_expired_code", "detail": "That code is wrong or has expired."},
)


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


def reset_code(mailbox: InMemoryEmailSender) -> str:
    return RESET_CODE.findall(mailbox.sent[-1].body)[-1]


def forgot(client: TestClient, email: str = EMAIL) -> tuple[int, Any]:
    response = client.post("/v1/auth/forgot-password", json={"email": email})
    return response.status_code, response.json()


def reset_token(client: TestClient, mailbox: InMemoryEmailSender, email: str = EMAIL) -> str:
    assert forgot(client, email) == SENT
    response = client.post(
        "/v1/auth/verify-reset-code", json={"email": email, "code": reset_code(mailbox)}
    )
    assert response.status_code == 200, response.text
    token: str = response.json()["reset_token"]
    return token


def login(client: TestClient, password: str, email: str = EMAIL) -> int:
    response = client.post("/v1/auth/login", json={"email": email, "password": password})
    return response.status_code


def wrong(code: str) -> str:
    return f"{(int(code) + 1) % 1_000_000:06d}"


# --- POST /v1/auth/forgot-password -----------------------------------------------------------


def test_forgot_password_emails_a_recovery_code(
    client: TestClient, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    signed_in(client, mailbox)
    assert forgot(client) == SENT
    email = mailbox.sent[-1]
    code = reset_code(mailbox)
    assert email.to == EMAIL
    assert email.subject == f"Your password reset code: {code}"
    assert "15 minutes" in email.body and "ignore this email" in email.body


def test_forgot_password_never_reveals_whether_the_account_exists(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    signed_in(client, mailbox)
    sent = len(mailbox.sent)
    assert forgot(client, "nobody@example.com") == SENT
    assert forgot(client, "not an email") == SENT
    assert len(mailbox.sent) == sent
    assert forgot(client) == SENT
    assert len(mailbox.sent) == sent + 1


def test_an_unverified_account_gets_no_code(
    client: TestClient, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    client.post("/v1/auth/signup", json={"email": EMAIL})
    clock.current += timedelta(minutes=2)
    assert forgot(client) == SENT
    assert len(mailbox.sent) == 1  # only the sign-up email


def test_forgot_password_is_throttled_to_one_a_minute(
    client: TestClient, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    signed_in(client, mailbox)
    assert forgot(client) == SENT
    sent = len(mailbox.sent)
    clock.current += timedelta(seconds=59)
    assert forgot(client) == SENT
    assert len(mailbox.sent) == sent
    clock.current += timedelta(seconds=1)
    assert forgot(client) == SENT
    assert len(mailbox.sent) == sent + 1


@pytest.mark.parametrize("body", [{}, {"email": 12}, {"email": ""}, {"email": EMAIL, "x": 1}])
def test_forgot_password_validates_the_body(client: TestClient, body: dict[str, Any]) -> None:
    assert client.post("/v1/auth/forgot-password", json=body).status_code == 422


# --- POST /v1/auth/verify-reset-code ---------------------------------------------------------


def test_verify_reset_code_returns_a_single_use_token(
    client: TestClient, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    signed_in(client, mailbox)
    forgot(client)
    body = {"email": EMAIL, "code": reset_code(mailbox)}

    response = client.post("/v1/auth/verify-reset-code", json=body)

    assert response.status_code == 200
    view = response.json()
    assert set(view) == {"reset_token", "expires_at"}
    assert TOKEN_FORMAT.fullmatch(view["reset_token"])
    assert view["expires_at"] == (clock.current + timedelta(minutes=15)).isoformat()
    again = client.post("/v1/auth/verify-reset-code", json=body)
    assert (again.status_code, again.json()) == BAD_CODE


def test_wrong_unknown_expired_and_exhausted_reset_codes_get_one_answer(
    client: TestClient, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    signed_in(client, mailbox)
    forgot(client)
    code = reset_code(mailbox)

    def verify(email: str, guess: str) -> tuple[int, Any]:
        response = client.post("/v1/auth/verify-reset-code", json={"email": email, "code": guess})
        return response.status_code, response.json()

    assert verify("nobody@example.com", code) == BAD_CODE
    for _ in range(5):
        assert verify(EMAIL, wrong(code)) == BAD_CODE
    assert verify(EMAIL, code) == BAD_CODE  # dead after 5 wrong guesses

    clock.current += timedelta(minutes=1)
    forgot(client)
    fresh = reset_code(mailbox)
    clock.current += timedelta(minutes=15)
    assert verify(EMAIL, fresh) == BAD_CODE  # expired


@pytest.mark.parametrize("code", ["12345", "1234567", "12345a", " 123456", 123456, None])
def test_a_reset_code_must_be_exactly_6_digits(client: TestClient, code: Any) -> None:
    response = client.post("/v1/auth/verify-reset-code", json={"email": EMAIL, "code": code})
    assert response.status_code == 422


def test_a_reset_code_is_rejected_at_verify_email_code(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    signed_in(client, mailbox)
    forgot(client)
    body = {"email": EMAIL, "code": reset_code(mailbox)}
    rejected = client.post("/v1/auth/verify-email-code", json=body)
    assert (rejected.status_code, rejected.json()) == BAD_CODE
    assert client.post("/v1/auth/verify-reset-code", json=body).status_code == 200


def test_a_sign_up_code_is_rejected_at_verify_reset_code(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    client.post("/v1/auth/signup", json={"email": EMAIL})
    body = {"email": EMAIL, "code": last_code(mailbox)}
    rejected = client.post("/v1/auth/verify-reset-code", json=body)
    assert (rejected.status_code, rejected.json()) == BAD_CODE
    assert client.post("/v1/auth/verify-email-code", json=body).status_code == 200


# --- POST /v1/auth/reset-password ------------------------------------------------------------


def test_reset_password_signs_in_and_revokes_every_old_session(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    first = signed_in(client, mailbox)
    second = client.post("/v1/auth/login", json={"email": EMAIL, "password": PASSWORD}).json()
    token = reset_token(client, mailbox)

    response = client.post(
        "/v1/auth/reset-password", json={"reset_token": token, "password": NEW_PASSWORD}
    )

    assert response.status_code == 200, response.text
    session = response.json()
    assert set(session) == {"token", "expires_at", "me"} and set(session["me"]) == ME_FIELDS
    assert session["me"]["email"] == EMAIL
    assert client.get("/v1/me", headers=bearer(session)).status_code == 200
    for old in (first, second):
        revoked = client.get("/v1/me", headers=bearer(old))
        assert (revoked.status_code, revoked.json()["error"]) == (401, "authentication_required")
    assert login(client, NEW_PASSWORD) == 200
    assert login(client, PASSWORD) == 401
    notice = mailbox.sent[-1]
    assert (notice.to, notice.subject) == (EMAIL, "Your password was changed")


def test_a_reset_token_is_single_use(client: TestClient, mailbox: InMemoryEmailSender) -> None:
    signed_in(client, mailbox)
    token = reset_token(client, mailbox)
    body = {"reset_token": token, "password": NEW_PASSWORD}
    assert client.post("/v1/auth/reset-password", json=body).status_code == 200
    again = client.post("/v1/auth/reset-password", json={**body, "password": "yet another one"})
    assert (again.status_code, again.json()["error"]) == (422, "invalid_or_expired_token")
    assert login(client, NEW_PASSWORD) == 200


def test_bad_and_expired_reset_tokens_are_422(
    client: TestClient, mailbox: InMemoryEmailSender, clock: FixedClock
) -> None:
    signed_in(client, mailbox)
    token = reset_token(client, mailbox)
    unknown = client.post(
        "/v1/auth/reset-password",
        json={"reset_token": "nope-nope-nope-nope", "password": NEW_PASSWORD},
    )
    assert (unknown.status_code, unknown.json()["error"]) == (422, "invalid_or_expired_token")
    assert unknown.json()["detail"]
    clock.current += timedelta(minutes=15)
    expired = client.post(
        "/v1/auth/reset-password", json={"reset_token": token, "password": NEW_PASSWORD}
    )
    assert expired.json() == unknown.json() and expired.status_code == 422
    assert login(client, PASSWORD) == 200


def test_a_verify_email_link_token_is_not_a_reset_token(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    client.post("/v1/auth/signup", json={"email": EMAIL})
    link_token = re.findall(r"verify-email\?token=([A-Za-z0-9_-]+)", mailbox.sent[-1].body)[-1]
    response = client.post(
        "/v1/auth/reset-password", json={"reset_token": link_token, "password": NEW_PASSWORD}
    )
    assert (response.status_code, response.json()["error"]) == (422, "invalid_or_expired_token")


def test_the_password_policy_applies_to_a_reset(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    signed_in(client, mailbox)
    token = reset_token(client, mailbox)
    short = client.post("/v1/auth/reset-password", json={"reset_token": token, "password": "short"})
    assert short.status_code == 422 and "10 to 128" in short.json()["detail"]
    ok = client.post(
        "/v1/auth/reset-password", json={"reset_token": token, "password": NEW_PASSWORD}
    )
    assert ok.status_code == 200  # the failed attempt did not spend the token


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"reset_token": "x" * 20},
        {"password": NEW_PASSWORD},
        {"reset_token": 1, "password": NEW_PASSWORD},
    ],
)
def test_reset_password_validates_the_body(client: TestClient, body: dict[str, Any]) -> None:
    assert client.post("/v1/auth/reset-password", json=body).status_code == 422


# --- Staff and inactive accounts (service level, memory and PostgreSQL) ----------------------


def _deactivate(uow_factory: Callable[[], UnitOfWork], email: str) -> None:
    with uow_factory() as uow:
        account = uow.accounts.get_by_email(email)
        assert account is not None
        account.deactivate()
        uow.accounts.update(account)
        uow.commit()


def _staff_member(staff: StaffService, mailbox: InMemoryEmailSender) -> str:
    staff.invite_from_cli(
        email="officer@example.com", full_name="Ofwono Peter", roles=["loan_officer"]
    )
    staff.set_password(last_invite_token(mailbox), PASSWORD)
    return "officer@example.com"


def test_active_staff_can_reset_their_password(
    identity: IdentityService, staff: StaffService, mailbox: InMemoryEmailSender
) -> None:
    email = _staff_member(staff, mailbox)
    identity.forgot_password(email)
    view = identity.verify_reset_code(email, reset_code(mailbox))
    session = identity.reset_password(view.reset_token, NEW_PASSWORD)
    assert "loan_officer" in session.me.roles
    assert identity.login(email, NEW_PASSWORD).me.email == email


def test_an_inactive_account_gets_no_code(
    identity: IdentityService,
    identity_uow: Callable[[], UnitOfWork],
    staff: StaffService,
    mailbox: InMemoryEmailSender,
) -> None:
    email = _staff_member(staff, mailbox)
    _deactivate(identity_uow, email)
    sent = len(mailbox.sent)
    identity.forgot_password(email)
    assert len(mailbox.sent) == sent


def test_a_token_stops_working_once_the_account_is_deactivated(
    identity: IdentityService,
    identity_uow: Callable[[], UnitOfWork],
    staff: StaffService,
    mailbox: InMemoryEmailSender,
) -> None:
    email = _staff_member(staff, mailbox)
    identity.forgot_password(email)
    view = identity.verify_reset_code(email, reset_code(mailbox))
    _deactivate(identity_uow, email)
    with pytest.raises(InvalidOrExpiredToken):
        identity.reset_password(view.reset_token, NEW_PASSWORD)


def test_only_the_code_digest_and_purpose_are_stored(
    identity: IdentityService,
    identity_uow: Callable[[], UnitOfWork],
    staff: StaffService,
    mailbox: InMemoryEmailSender,
) -> None:
    email = _staff_member(staff, mailbox)
    identity.forgot_password(email)
    code = reset_code(mailbox)
    with identity_uow() as uow:
        account = uow.accounts.get_by_email(email)
    assert account is not None and account.email_code is not None
    assert account.email_code.purpose is CodePurpose.RESET_PASSWORD
    assert code not in account.email_code.code_digest
    assert account.email_code.expires_at == account.email_code.issued_at + timedelta(minutes=15)
    with pytest.raises(InvalidOrExpiredCode):
        identity.verify_email_code(email, code)
