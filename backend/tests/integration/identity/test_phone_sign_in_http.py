"""Phone number sign-in over HTTP (docs/api/mvp-contract.md, ADR 0009)."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.identity.application.errors import InvalidPhoneToken
from lending.identity.application.ports import PhoneIdentity, UnitOfWork
from lending.identity.infrastructure.mail import InMemoryEmailSender
from lending.origination.domain.loan_application import ProductTerms
from tests.support import FixedClock

from .test_http import bearer, build_client

PHONE = "+256772123456"


class Phones:
    """A token is just the number it proves; anything else is refused."""

    def verify(self, id_token: str) -> PhoneIdentity:
        if not id_token.startswith("+"):
            raise InvalidPhoneToken("invalid phone verification token")
        return PhoneIdentity(subject=id_token, phone_number=id_token)


@pytest.fixture
def client(
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
    mailbox: InMemoryEmailSender,
    personal_loan_v1: ProductTerms,
) -> Iterator[TestClient]:
    with build_client(
        identity_uow, clock, mailbox, personal_loan_v1, None, Phones()
    ) as test_client:
        yield test_client


def sign_in(client: TestClient, token: str = PHONE) -> Any:
    return client.post("/v1/auth/phone", json={"id_token": token})


def test_first_sign_in_creates_a_borrower_without_email_or_onboarding(client: TestClient) -> None:
    response = sign_in(client)
    assert response.status_code == 200, response.text
    me = client.get("/v1/me", headers=bearer(response.json())).json()
    assert me["email"] is None
    assert me["roles"] == ["borrower"]
    assert me["onboarding_completed"] is False


def test_later_sign_in_reaches_the_same_account(client: TestClient) -> None:
    first = sign_in(client).json()["me"]["id"]
    assert sign_in(client).json()["me"]["id"] == first
    assert sign_in(client, "+256701000000").json()["me"]["id"] != first


def test_a_forged_proof_and_a_foreign_number_are_refused(client: TestClient) -> None:
    for token in ("forged", "+254712345678"):
        response = sign_in(client, token)
        assert response.status_code == 422
        assert response.json()["error"] == "invalid_phone_token"


def test_a_referral_code_is_kept_only_on_a_new_account(
    client: TestClient, identity_uow: Callable[[], UnitOfWork]
) -> None:
    body = {"id_token": PHONE, "referral_code": " ab-123 "}
    assert client.post("/v1/auth/phone", json=body).status_code == 200
    body["referral_code"] = "OTHER"
    assert client.post("/v1/auth/phone", json=body).status_code == 200
    with identity_uow() as uow:
        account = uow.accounts.get_by_login_phone(PHONE)
    assert account is not None and account.referral_code == "AB-123"


def test_a_malformed_referral_code_is_refused(client: TestClient) -> None:
    body = {"id_token": PHONE, "referral_code": "no spaces!"}
    assert client.post("/v1/auth/phone", json=body).status_code == 422


def test_a_deactivated_account_cannot_sign_in(
    client: TestClient, identity_uow: Callable[[], UnitOfWork]
) -> None:
    sign_in(client)
    with identity_uow() as uow:
        account = uow.accounts.get_by_login_phone(PHONE)
        assert account is not None
        account.deactivate()
        uow.accounts.update(account)
        uow.commit()
    response = sign_in(client)
    assert response.status_code == 403
    assert response.json()["error"] == "account_disabled"


def test_phone_sign_in_needs_sms_configured(
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
    mailbox: InMemoryEmailSender,
    personal_loan_v1: ProductTerms,
) -> None:
    with build_client(identity_uow, clock, mailbox, personal_loan_v1, None) as unconfigured:
        response = sign_in(unconfigured)
    assert response.status_code == 503
    assert response.json()["error"] == "phone_not_configured"
