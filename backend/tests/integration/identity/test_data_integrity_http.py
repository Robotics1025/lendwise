"""Borrower data integrity over HTTP (ADR 0022).

Runs on memory and on PostgreSQL (the `identity_uow` fixture), so the partial unique indexes
and the NUL handling are exercised against the real database too.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import Any
from uuid import UUID

import pytest
from fastapi.testclient import TestClient

from lending.identity.application.ports import UnitOfWork
from lending.identity.infrastructure.mail import InMemoryEmailSender
from lending.origination.domain.loan_application import ProductTerms
from tests.integration.origination.test_http_api import submit_body
from tests.support import FixedClock
from tests.support_kyc import (
    BACK,
    DETAILS,
    OFFICER,
    ONBOARDING,
    SELFIE,
    decide_identity,
    image_bytes,
    make_verification_service,
    submit_identity,
    upload,
)

from .test_http import bearer, build_client, signed_in

NIN_IN_USE = "This National ID is already linked to another LendWise account. Contact support."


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


def email_borrower(client: TestClient, mailbox: InMemoryEmailSender, email: str) -> dict[str, str]:
    return bearer(signed_in(client, mailbox, email))


def phone_borrower(client: TestClient, phone: str = "+256772123456") -> dict[str, str]:
    session = client.post("/v1/auth/phone", json={"id_token": f"dev-sms:{phone}", "pin": "2580"})
    assert session.status_code == 200, session.text
    return {"Authorization": f"Bearer {session.json()['token']}"}


def me_id(client: TestClient, headers: dict[str, str]) -> UUID:
    return UUID(client.get("/v1/me", headers=headers).json()["id"])


def audit_actions(uow_factory: Callable[[], UnitOfWork], account: UUID) -> list[Any]:
    with uow_factory() as uow:
        return list(uow.audit.for_account(account))


# --- One National ID, one account --------------------------------------------------------


def test_a_nin_on_a_submitted_identity_cannot_be_used_by_another_account(
    client: TestClient, mailbox: InMemoryEmailSender, identity_uow: Callable[[], UnitOfWork]
) -> None:
    first = email_borrower(client, mailbox, "first@example.com")
    submit_identity(client, first)
    second = email_borrower(client, mailbox, "second@example.com")
    assert client.post("/v1/me/onboarding", json=ONBOARDING, headers=second).status_code == 200

    lower = {**DETAILS, "nin": DETAILS["nin"].lower(), "card_number": "999999999"}
    refused = client.put("/v1/me/identity", json=lower, headers=second)
    assert refused.status_code == 409
    assert refused.json() == {
        "error": "nin_in_use",
        "detail": NIN_IN_USE,
        "fields": [{"field": "nin", "message": NIN_IN_USE}],
    }
    same_card = {**DETAILS, "nin": "CF99999999999Z"}
    assert client.put("/v1/me/identity", json=same_card, headers=second).status_code == 409

    entries = audit_actions(identity_uow, me_id(client, second))
    flagged = [e for e in entries if e.action == "identity.nin_in_use"]
    assert len(flagged) == 2
    assert flagged[0].detail == {"other_account_id": str(me_id(client, first))}


def test_a_rejected_identity_frees_its_nin(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    first = email_borrower(client, mailbox, "first@example.com")
    submit_identity(client, first)
    assert decide_identity(client, str(me_id(client, first)), "reject").status_code == 200
    second = email_borrower(client, mailbox, "second@example.com")
    view = submit_identity(client, second)
    assert view["status"] == "pending"


def test_submission_rechecks_the_nin(client: TestClient, mailbox: InMemoryEmailSender) -> None:
    """Two accounts may hold the same draft NIN; only the first to submit keeps it."""
    first = email_borrower(client, mailbox, "first@example.com")
    second = email_borrower(client, mailbox, "second@example.com")
    for who in (first, second):
        assert client.post("/v1/me/onboarding", json=ONBOARDING, headers=who).status_code == 200
        assert client.put("/v1/me/identity", json=DETAILS, headers=who).status_code == 200
        assert upload(client, who, "id_front", image_bytes()).status_code == 201
        assert upload(client, who, "id_back", image_bytes(color=BACK)).status_code == 201
    assert client.post("/v1/me/identity/submission", headers=first).status_code == 200
    late = client.post("/v1/me/identity/submission", headers=second)
    assert (late.status_code, late.json()["error"]) == (409, "nin_in_use")


# --- NIN and gender ----------------------------------------------------------------------


def test_nin_sex_letter_must_match_the_declared_gender(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    borrower = email_borrower(client, mailbox, "amina@example.com")
    male = {**ONBOARDING, "profile": {**ONBOARDING["profile"], "gender": "male"}}
    assert client.post("/v1/me/onboarding", json=male, headers=borrower).status_code == 200
    refused = client.put("/v1/me/identity", json=DETAILS, headers=borrower)  # CF...: female
    assert (refused.status_code, refused.json()["error"]) == (422, "nin_gender_mismatch")
    assert "gender" in refused.json()["detail"] and DETAILS["nin"] not in refused.text


def test_gender_saved_after_the_nin_is_checked_too(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    borrower = email_borrower(client, mailbox, "amina@example.com")
    assert client.put("/v1/me/identity", json=DETAILS, headers=borrower).status_code == 200
    male = {**ONBOARDING, "profile": {**ONBOARDING["profile"], "gender": "male"}}
    refused = client.post("/v1/me/onboarding", json=male, headers=borrower)
    assert (refused.status_code, refused.json()["error"]) == (422, "nin_gender_mismatch")
    female = {**ONBOARDING, "profile": {**ONBOARDING["profile"], "gender": "female"}}
    assert client.post("/v1/me/onboarding", json=female, headers=borrower).status_code == 200


# --- The profile locks with the identity --------------------------------------------------


def test_name_and_number_lock_once_the_identity_is_submitted(
    client: TestClient, mailbox: InMemoryEmailSender, identity_uow: Callable[[], UnitOfWork]
) -> None:
    borrower = email_borrower(client, mailbox, "amina@example.com")
    submit_identity(client, borrower)
    for change in ({"full_name": "Someone Else"}, {"mobile_money_number": "0701000123"}):
        refused = client.post("/v1/me/onboarding", json={**ONBOARDING, **change}, headers=borrower)
        assert (refused.status_code, refused.json()["error"]) == (409, "profile_locked")
    moved = {**ONBOARDING, "profile": {**ONBOARDING["profile"], "address": "Ntinda"}}
    assert client.post("/v1/me/onboarding", json=moved, headers=borrower).status_code == 200
    changes = [
        e
        for e in audit_actions(identity_uow, me_id(client, borrower))
        if e.action == "onboarding_changed"
    ]
    assert [c.detail for c in changes] == [{"fields": "profile"}]


def test_before_submission_the_name_may_change_and_is_audited(
    client: TestClient, mailbox: InMemoryEmailSender, identity_uow: Callable[[], UnitOfWork]
) -> None:
    borrower = email_borrower(client, mailbox, "amina@example.com")
    assert client.post("/v1/me/onboarding", json=ONBOARDING, headers=borrower).status_code == 200
    renamed = {**ONBOARDING, "full_name": "Amina N. Nakato"}
    assert client.post("/v1/me/onboarding", json=renamed, headers=borrower).status_code == 200
    changes = [
        e.detail
        for e in audit_actions(identity_uow, me_id(client, borrower))
        if e.action == "onboarding_changed"
    ]
    assert changes == [{"fields": "full_name"}]


# --- The payout number ---------------------------------------------------------------------


def test_a_phone_account_must_use_its_sign_in_number(client: TestClient) -> None:
    borrower = phone_borrower(client)
    other = {**ONBOARDING, "mobile_money_number": "0701000123"}
    refused = client.post("/v1/me/onboarding", json=other, headers=borrower)
    assert (refused.status_code, refused.json()["error"]) == (422, "payout_number_mismatch")
    assert refused.json()["fields"][0]["field"] == "mobile_money_number"
    local = {**ONBOARDING, "mobile_money_number": "0772123456"}
    done = client.post("/v1/me/onboarding", json=local, headers=borrower)
    assert done.status_code == 200 and done.json()["mobile_money_number"] == "256772123456"


def test_an_email_account_needs_a_verified_phone_to_apply(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    borrower = email_borrower(client, mailbox, "amina@example.com")
    assert client.post("/v1/me/onboarding", json=ONBOARDING, headers=borrower).status_code == 200
    assert client.put("/v1/me/identity", json=DETAILS, headers=borrower).status_code == 200
    assert upload(client, borrower, "id_front", image_bytes()).status_code == 201
    assert upload(client, borrower, "id_back", image_bytes(color=BACK)).status_code == 201
    assert client.post("/v1/me/identity/submission", headers=borrower).status_code == 200
    key = {"Idempotency-Key": "apply-key-00001"}
    blocked = client.post("/v1/loan-applications", json=submit_body(), headers={**borrower, **key})
    assert (blocked.status_code, blocked.json()["error"]) == (409, "phone_not_verified")
    proof = {"id_token": "dev-sms:+256772123456"}
    assert client.post("/v1/me/phone-verification", json=proof, headers=borrower).status_code == 200
    created = client.post("/v1/loan-applications", json=submit_body(), headers={**borrower, **key})
    assert created.status_code == 201, created.text


# --- Uploads --------------------------------------------------------------------------------


def test_the_same_image_cannot_be_two_documents(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    borrower = email_borrower(client, mailbox, "amina@example.com")
    assert upload(client, borrower, "id_front", image_bytes()).status_code == 201
    for kind in ("id_back", "selfie"):
        refused = upload(client, borrower, kind, image_bytes())
        assert (refused.status_code, refused.json()["error"]) == (422, "duplicate_document")
    assert upload(client, borrower, "selfie", image_bytes(color=SELFIE)).status_code == 201
    # Replacing a kind with its own image again is fine.
    assert upload(client, borrower, "id_front", image_bytes()).status_code == 201


def test_staff_pdfs_download_as_sandboxed_attachments(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    borrower = email_borrower(client, mailbox, "amina@example.com")
    pdf = b"%PDF-1.4\n%fake payslip\n"
    assert upload(client, borrower, "income_proof", pdf, name="p.pdf").status_code == 201
    account = me_id(client, borrower)
    response = client.get(f"/v1/identity-reviews/{account}/documents/income_proof", headers=OFFICER)
    assert response.status_code == 200
    assert response.headers["content-disposition"].startswith("attachment")
    assert response.headers["content-security-policy"] == "sandbox"
    assert response.headers["x-content-type-options"] == "nosniff"


def test_upload_bodies_over_the_limit_are_refused_before_parsing(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    borrower = email_borrower(client, mailbox, "amina@example.com")
    huge = b"\xff\xd8\xff" + b"\x00" * (7 * 1024 * 1024)
    refused = upload(client, borrower, "id_front", huge)
    assert (refused.status_code, refused.json()["error"]) == (413, "file_too_large")


# --- Clean text and one error shape ---------------------------------------------------------


@pytest.mark.parametrize(
    "body",
    [
        {**ONBOARDING, "full_name": "Amina\u0000Nakato"},
        {**ONBOARDING, "profile": {**ONBOARDING["profile"], "address": "Kira\u0000"}},
        {**ONBOARDING, "profile": {**ONBOARDING["profile"], "employer": "\u0000"}},
    ],
)
def test_nul_in_onboarding_is_a_422_not_a_500(
    client: TestClient, mailbox: InMemoryEmailSender, body: dict[str, Any]
) -> None:
    borrower = email_borrower(client, mailbox, "amina@example.com")
    response = client.post("/v1/me/onboarding", json=body, headers=borrower)
    assert response.status_code == 422, response.text
    assert response.json()["fields"][0]["field"].endswith(("full_name", "address", "employer"))


def test_schema_errors_list_fields_without_echoing_input(
    client: TestClient, mailbox: InMemoryEmailSender
) -> None:
    borrower = email_borrower(client, mailbox, "amina@example.com")
    body = {**ONBOARDING, "profile": {**ONBOARDING["profile"], "secret": "CF90012345678A"}}
    response = client.post("/v1/me/onboarding", json=body, headers=borrower)
    assert response.status_code == 422
    payload = response.json()
    assert payload["error"] == "invalid_request"
    assert payload["fields"] == [
        {"field": "profile.secret", "message": "This field is not allowed."}
    ]
    assert "CF90012345678A" not in response.text


# --- Contacts -------------------------------------------------------------------------------


def test_notifications_reach_only_a_verified_email(
    client: TestClient,
    mailbox: InMemoryEmailSender,
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
) -> None:
    borrower = phone_borrower(client)
    answers = {
        "residence_years": "2_4",
        "home_owner": "self",
        "relationship_status": "single",
        "dependants": "0",
        "in_school": "no",
        "education": "secondary",
        "employment": "full_time",
        "job_role": "Teacher",
        "industry": "Education",
        "job_years": "2_4",
        "pay_frequency": "monthly",
        "income_band": "350k_700k",
        "borrowed_last_year": "never",
        "family_phone": "0701000123",
        "family_name": "Sarah Nakato",
        "family_relationship": "sibling",
        "reference_phone": "0782000123",
        "reference_name": "John Okello",
        "reference_relationship": "friend",
        "email": "typed@example.com",
        "heard_from": "friend_family",
    }
    saved = client.put("/v1/me/credit-profile", json=answers, headers=borrower)
    assert saved.status_code == 200, saved.text
    contact = make_verification_service(identity_uow, clock).borrower_contact(
        str(me_id(client, borrower))
    )
    assert contact is not None and contact.email is None
