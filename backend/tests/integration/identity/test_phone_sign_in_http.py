"""Phone number and PIN sign-in over HTTP (docs/api/mvp-contract.md, ADR 0009)."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from datetime import timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.identity.application.errors import InvalidPhoneToken
from lending.identity.application.ports import PhoneIdentity, UnitOfWork
from lending.identity.infrastructure.mail import InMemoryEmailSender
from lending.origination.domain.loan_application import ProductTerms
from tests.support import FixedClock
from tests.support_kyc import DETAILS, submit_identity

from .test_http import bearer, build_client

PHONE = "+256772123456"
PIN = "4071"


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


def sign_in(client: TestClient, token: str = PHONE, pin: str = PIN) -> Any:
    return client.post("/v1/auth/phone", json={"id_token": token, "pin": pin})


def pin_set(client: TestClient, token: str = PHONE) -> bool:
    response = client.post("/v1/auth/phone/status", json={"id_token": token})
    assert response.status_code == 200, response.text
    result: bool = response.json()["pin_set"]
    return result


def test_a_new_number_creates_its_pin_and_account(client: TestClient) -> None:
    assert pin_set(client) is False
    response = sign_in(client)
    assert response.status_code == 200, response.text
    me = client.get("/v1/me", headers=bearer(response.json())).json()
    assert me["email"] is None and me["roles"] == ["borrower"]
    assert me["onboarding_completed"] is False
    assert pin_set(client) is True


def test_a_returning_number_needs_its_pin(client: TestClient) -> None:
    first = sign_in(client).json()["me"]["id"]
    assert sign_in(client).json()["me"]["id"] == first
    wrong = sign_in(client, pin="9402")
    assert wrong.status_code == 401
    assert wrong.json()["error"] == "invalid_pin"


def test_a_weak_pin_creates_nothing(client: TestClient) -> None:
    assert sign_in(client, pin="1234").status_code == 422
    assert pin_set(client) is False


def test_fifth_wrong_pin_locks_even_the_right_pin(client: TestClient, clock: FixedClock) -> None:
    sign_in(client)
    for attempt in range(5):
        expected = 429 if attempt == 4 else 401
        assert sign_in(client, pin="9402").status_code == expected
    locked = sign_in(client)
    assert locked.status_code == 429
    assert locked.json()["error"] == "pin_locked"
    clock.current += timedelta(minutes=15)
    assert sign_in(client).status_code == 200


def test_a_correct_pin_resets_the_wrong_count(client: TestClient) -> None:
    sign_in(client)
    for _ in range(4):
        sign_in(client, pin="9402")
    assert sign_in(client).status_code == 200
    for _ in range(4):
        sign_in(client, pin="9402")
    assert sign_in(client).status_code == 200


def test_reset_pin_replaces_it_and_signs_out_other_devices(client: TestClient) -> None:
    old = bearer(sign_in(client).json())
    reset = client.post("/v1/auth/phone/reset-pin", json={"id_token": PHONE, "pin": "5820"})
    assert reset.status_code == 200, reset.text
    assert client.get("/v1/me", headers=old).status_code == 401
    assert sign_in(client).status_code == 401
    assert sign_in(client, pin="5820").status_code == 200


def test_reset_pin_for_an_unknown_number(client: TestClient) -> None:
    reset = client.post("/v1/auth/phone/reset-pin", json={"id_token": PHONE, "pin": "5820"})
    assert reset.status_code == 404
    assert reset.json()["error"] == "phone_not_registered"


def test_reset_pin_needs_the_national_id_once_on_file(client: TestClient) -> None:
    submit_identity(client, bearer(sign_in(client).json()))
    for national_id in (None, "CM00000000000X"):
        refused = client.post(
            "/v1/auth/phone/reset-pin",
            json={"id_token": PHONE, "pin": "5820", "national_id": national_id},
        )
        assert refused.status_code == 422
        assert refused.json()["error"] == "identity_mismatch"
    assert sign_in(client).status_code == 200  # the old PIN still works
    allowed = client.post(
        "/v1/auth/phone/reset-pin",
        json={"id_token": PHONE, "pin": "5820", "national_id": DETAILS["nin"].lower()},
    )
    assert allowed.status_code == 200, allowed.text


def test_a_referral_code_is_kept_only_on_a_new_account(
    client: TestClient, identity_uow: Callable[[], UnitOfWork]
) -> None:
    referrer = sign_in(client, "+256701000010").json()
    other = sign_in(client, "+256701000011").json()
    code = client.get("/v1/me/referrals", headers=bearer(referrer)).json()["invite_code"]
    other_code = client.get("/v1/me/referrals", headers=bearer(other)).json()["invite_code"]
    assert code and code.startswith("LW-") and other_code and other_code != code
    body = {"id_token": PHONE, "pin": PIN, "referral_code": f" {code.lower()} "}
    assert client.post("/v1/auth/phone", json=body).status_code == 200
    body["referral_code"] = other_code
    assert client.post("/v1/auth/phone", json=body).status_code == 200
    with identity_uow() as uow:
        account = uow.accounts.get_by_login_phone(PHONE)
    assert account is not None and account.referral_code == code


def test_unknown_and_phone_referral_codes_are_rejected_without_creating_account(
    client: TestClient, identity_uow: Callable[[], UnitOfWork]
) -> None:
    sign_in(client, PHONE)
    for bad_code in ("LW-ZZZZZZ", "0772123456"):
        response = client.post(
            "/v1/auth/phone",
            json={"id_token": "+256701000099", "pin": PIN, "referral_code": bad_code},
        )
        assert response.status_code == 422, response.text
        assert response.json()["error"] == "invalid_referral_code"
    with identity_uow() as uow:
        assert uow.accounts.get_by_login_phone("+256701000099") is None


def test_deactivated_referrer_invite_code_is_rejected(
    client: TestClient, identity_uow: Callable[[], UnitOfWork]
) -> None:
    me = sign_in(client, PHONE).json()
    code = client.get("/v1/me/referrals", headers=bearer(me)).json()["invite_code"]
    with identity_uow() as uow:
        account = uow.accounts.get_by_login_phone(PHONE)
        assert account is not None
        account.deactivate()
        uow.accounts.update(account)
        uow.commit()
    response = client.post(
        "/v1/auth/phone",
        json={"id_token": "+256701000088", "pin": PIN, "referral_code": code},
    )
    assert response.status_code == 422, response.text
    assert response.json()["error"] == "invalid_referral_code"


def test_a_malformed_referral_code_is_refused(client: TestClient) -> None:
    body = {"id_token": PHONE, "pin": PIN, "referral_code": "no spaces!"}
    assert client.post("/v1/auth/phone", json=body).status_code == 422


def test_forged_proofs_and_foreign_numbers_are_refused(client: TestClient) -> None:
    for token in ("forged", "+254712345678"):
        response = sign_in(client, token)
        assert response.status_code == 422
        assert response.json()["error"] == "invalid_phone_token"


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
    with build_client(identity_uow, clock, mailbox, personal_loan_v1, None, None) as unconfigured:
        response = sign_in(unconfigured)
    assert response.status_code == 503
    assert response.json()["error"] == "phone_not_configured"


def test_change_pin_needs_the_current_one(client: TestClient) -> None:
    headers = bearer(sign_in(client).json())
    body = {"current_pin": "9402", "new_pin": "5820"}
    wrong = client.post("/v1/me/pin", json=body, headers=headers)
    assert wrong.status_code == 401
    assert wrong.json()["error"] == "invalid_pin"
    weak = client.post("/v1/me/pin", json={"current_pin": PIN, "new_pin": "1234"}, headers=headers)
    assert weak.status_code == 422
    body["current_pin"] = PIN
    assert client.post("/v1/me/pin", json=body, headers=headers).status_code == 204
    assert sign_in(client).status_code == 401
    assert sign_in(client, pin="5820").status_code == 200


def test_change_pin_needs_a_session(client: TestClient) -> None:
    body = {"current_pin": PIN, "new_pin": "5820"}
    assert client.post("/v1/me/pin", json=body).status_code == 401


def test_marketing_choice_starts_at_sign_up_and_can_change(client: TestClient) -> None:
    body = {"id_token": PHONE, "pin": PIN, "marketing_opt_in": True}
    session = client.post("/v1/auth/phone", json=body).json()
    assert session["me"]["marketing_opt_in"] is True
    headers = bearer(session)
    changed = client.post("/v1/me/marketing", json={"subscribed": False}, headers=headers)
    assert changed.status_code == 200, changed.text
    assert changed.json()["marketing_opt_in"] is False
    assert sign_in(client).json()["me"]["marketing_opt_in"] is False


def test_marketing_needs_a_borrower_session(client: TestClient) -> None:
    body = {"subscribed": True}
    assert client.post("/v1/me/marketing", json=body).status_code == 401
    staff = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "admin"}
    assert client.post("/v1/me/marketing", json=body, headers=staff).status_code == 403


CREDIT_PROFILE = {
    "residence_years": "2_4",
    "home_owner": "family",
    "relationship_status": "single",
    "dependants": "3",
    "in_school": "no",
    "education": "tertiary",
    "employment": "full_time",
    "job_role": "Teacher",
    "industry": "Education",
    "job_years": "under_2",
    "pay_frequency": "monthly",
    "income_band": "350k_700k",
    "borrowed_last_year": "never",
    "family_phone": "0701000001",
    "family_name": "Sarah Nakato",
    "family_relationship": "parent",
    "heard_from": "friend_family",
}


def test_credit_profile_is_saved_and_marked_complete(client: TestClient) -> None:
    headers = bearer(sign_in(client).json())
    saved = client.put("/v1/me/credit-profile", json=CREDIT_PROFILE, headers=headers)
    assert saved.status_code == 200, saved.text
    assert saved.json()["credit_profile_completed"] is True


def test_credit_profile_refuses_unknown_answers_and_own_number(client: TestClient) -> None:
    headers = bearer(sign_in(client).json())
    wrong = {**CREDIT_PROFILE, "income_band": "millions"}
    assert client.put("/v1/me/credit-profile", json=wrong, headers=headers).status_code == 422
    own = {**CREDIT_PROFILE, "family_phone": "0772123456"}
    assert client.put("/v1/me/credit-profile", json=own, headers=headers).status_code == 422


def test_credit_profile_keeps_one_contact_and_ignores_an_old_apps_second_contact(
    client: TestClient,
) -> None:
    headers = bearer(sign_in(client).json())
    old_app = {
        **CREDIT_PROFILE,
        "reference_phone": "0701000002",
        "reference_name": "Peter Okello",
        "reference_relationship": "friend",
    }
    saved = client.put("/v1/me/credit-profile", json=old_app, headers=headers)
    assert saved.status_code == 200, saved.text


def test_credit_profile_needs_a_borrower_session(client: TestClient) -> None:
    assert client.put("/v1/me/credit-profile", json=CREDIT_PROFILE).status_code == 401
    staff = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "admin"}
    response = client.put("/v1/me/credit-profile", json=CREDIT_PROFILE, headers=staff)
    assert response.status_code == 403


def test_invites_track_friends_who_used_my_server_generated_code(client: TestClient) -> None:
    me = sign_in(client).json()
    my_code = client.get("/v1/me/referrals", headers=bearer(me)).json()["invite_code"]
    assert my_code is not None and my_code.startswith("LW-") and len(my_code) == 9
    assert "772123456" not in my_code

    other_user = sign_in(client, "+256701000009").json()
    other_code = client.get("/v1/me/referrals", headers=bearer(other_user)).json()["invite_code"]

    for friend, code in (
        ("+256701000001", my_code),
        ("+256701000002", my_code.replace("-", "").lower()),
    ):
        body = {"id_token": friend, "pin": PIN, "referral_code": code}
        assert client.post("/v1/auth/phone", json=body).status_code == 200
    other = {"id_token": "+256701000003", "pin": PIN, "referral_code": other_code}
    assert client.post("/v1/auth/phone", json=other).status_code == 200

    response = client.get("/v1/me/referrals", headers=bearer(me))

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["invite_code"] == my_code
    assert (body["signed_up"], body["verified"]) == (2, 0)
    assert {f["phone"] for f in body["friends"]} == {"0701•••001", "0701•••002"}
    assert {f["stage"] for f in body["friends"]} == {"signed_up"}


def test_my_own_number_as_code_is_rejected(client: TestClient) -> None:
    body = {"id_token": PHONE, "pin": PIN, "referral_code": "0772123456"}
    response = client.post("/v1/auth/phone", json=body)
    assert response.status_code == 422
    assert response.json()["error"] == "invalid_referral_code"


def test_invites_need_a_session(client: TestClient) -> None:
    assert client.get("/v1/me/referrals").status_code == 401
