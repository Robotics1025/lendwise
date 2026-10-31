"""Identity verification over HTTP (contract "Identity verification"), wired like the dev app:
bearer sessions for borrowers, development headers for staff, origination checking identity."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.identity.application.ports import UnitOfWork
from lending.identity.infrastructure.mail import InMemoryEmailSender
from lending.origination.domain.loan_application import ProductTerms
from tests.integration.origination.test_http_api import submit_body
from tests.support import FixedClock
from tests.support_kyc import (
    DETAILS,
    OFFICER,
    ONBOARDING,
    decide_identity,
    image_bytes,
    submit_identity,
    upload,
)

from .test_http import bearer, build_client, signed_in

IDENTITY_VIEW_FIELDS = {
    "status",
    "nin_masked",
    "card_number_masked",
    "date_of_birth",
    "documents",
    "selfie_required",
    "submitted_at",
    "decided_at",
    "rejection_reason",
}
REVIEW_FIELDS = {
    "account_id",
    "status",
    "full_name",
    "email",
    "mobile_money_number",
    "nin",
    "card_number",
    "date_of_birth",
    "documents",
    "submitted_at",
    "decided_at",
    "decided_by",
    "reason_code",
    "note",
}
MANAGER = {"X-Dev-Actor-Id": "manager-1", "X-Dev-Actor-Roles": "credit_manager"}
AUDITOR = {"X-Dev-Actor-Id": "auditor-1", "X-Dev-Actor-Roles": "auditor"}
PRODUCT = {"X-Dev-Actor-Id": "pm-1", "X-Dev-Actor-Roles": "product_manager"}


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


@pytest.fixture
def borrower(client: TestClient, mailbox: InMemoryEmailSender) -> dict[str, str]:
    return bearer(signed_in(client, mailbox))


def account_id(client: TestClient, borrower: dict[str, str]) -> str:
    value: str = client.get("/v1/me", headers=borrower).json()["id"]
    return value


def apply(client: TestClient, borrower: dict[str, str], key: str = "submit-key-0001") -> Any:
    body = submit_body()
    return client.post(
        "/v1/loan-applications", json=body, headers={**borrower, "Idempotency-Key": key}
    )


# --- Borrower endpoints --------------------------------------------------------------------


def test_identity_view_shape_and_flow(client: TestClient, borrower: dict[str, str]) -> None:
    start = client.get("/v1/me/identity", headers=borrower)
    assert start.status_code == 200
    assert set(start.json()) == IDENTITY_VIEW_FIELDS
    assert start.json()["status"] == "not_started"
    assert start.headers["Cache-Control"] == "no-store"

    saved = client.put("/v1/me/identity", json=DETAILS, headers=borrower)
    assert (saved.status_code, saved.json()["status"]) == (200, "in_progress")
    assert saved.json()["nin_masked"] == "**********678A"
    assert "CF90012345678A" not in saved.text

    view = submit_identity(client, borrower)
    assert view["status"] == "pending"
    assert [d["kind"] for d in view["documents"]] == ["id_front", "id_back"]
    assert client.get("/v1/me", headers=borrower).json()["identity_status"] == "pending"


def test_upload_returns_201_and_error_codes(client: TestClient, borrower: dict[str, str]) -> None:
    ok = upload(client, borrower, "id_front", image_bytes())
    assert (ok.status_code, set(ok.json())) == (201, IDENTITY_VIEW_FIELDS)

    too_large = upload(client, borrower, "id_front", b"\xff\xd8\xff" + b"\x00" * (5 * 1024 * 1024))
    assert (too_large.status_code, too_large.json()["error"]) == (413, "file_too_large")

    text = upload(client, borrower, "id_front", b"hello, not an image", name="id.jpg")
    assert (text.status_code, text.json()["error"]) == (415, "unsupported_image")

    small = upload(client, borrower, "id_front", image_bytes(size=(500, 800)))
    assert (small.status_code, small.json()["error"]) == (422, "image_too_small")

    # A PNG named and labelled as a JPEG is accepted for what its bytes are.
    disguised = upload(client, borrower, "id_back", image_bytes("PNG"), name="back.jpg")
    assert disguised.status_code == 201


PDF = b"%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n"


def test_optional_profile_photo_and_income_proof(
    client: TestClient, borrower: dict[str, str]
) -> None:
    photo = upload(client, borrower, "profile_photo", image_bytes())
    assert photo.status_code == 201
    pdf_photo = upload(client, borrower, "profile_photo", PDF, name="me.pdf")
    assert (pdf_photo.status_code, pdf_photo.json()["error"]) == (415, "unsupported_image")

    payslip = upload(client, borrower, "income_proof", PDF, name="payslip.pdf")
    assert payslip.status_code == 201
    refs = {d["kind"]: d["content_type"] for d in payslip.json()["documents"]}
    assert refs == {"profile_photo": "image/jpeg", "income_proof": "application/pdf"}
    # An income proof may also be a photo of the payslip.
    assert upload(client, borrower, "income_proof", image_bytes()).status_code == 201
    junk = upload(client, borrower, "income_proof", b"hello, not a document", name="x.pdf")
    assert (junk.status_code, junk.json()["error"]) == (415, "unsupported_image")
    assert "or a PDF" in junk.json()["detail"]


def test_pdfs_are_refused_for_id_images(client: TestClient, borrower: dict[str, str]) -> None:
    for kind in ("id_front", "id_back", "selfie"):
        refused = upload(client, borrower, kind, PDF, name="id.pdf")
        assert (refused.status_code, refused.json()["error"]) == (415, "unsupported_image")


def test_optional_documents_are_not_required_to_submit(
    client: TestClient, borrower: dict[str, str]
) -> None:
    view = submit_identity(client, borrower)
    assert view["status"] == "pending"


def test_staff_read_an_income_proof_pdf_as_application_pdf(
    client: TestClient, borrower: dict[str, str]
) -> None:
    assert upload(client, borrower, "income_proof", PDF, name="payslip.pdf").status_code == 201
    assert upload(client, borrower, "profile_photo", image_bytes()).status_code == 201
    submit_identity(client, borrower)
    me_id = account_id(client, borrower)

    pdf = client.get(f"/v1/identity-reviews/{me_id}/documents/income_proof", headers=OFFICER)
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.headers["Cache-Control"] == "no-store"
    assert pdf.content == PDF
    photo = client.get(f"/v1/identity-reviews/{me_id}/documents/profile_photo", headers=OFFICER)
    assert (photo.status_code, photo.headers["content-type"]) == (200, "image/jpeg")
    review = client.get(f"/v1/identity-reviews/{me_id}", headers=AUDITOR).json()
    assert [d["kind"] for d in review["documents"]] == [
        "id_front",
        "id_back",
        "profile_photo",
        "income_proof",
    ]


def test_upload_validates_the_form(client: TestClient, borrower: dict[str, str]) -> None:
    assert upload(client, borrower, "passport", image_bytes()).status_code == 422
    missing_file = client.post(
        "/v1/me/identity/documents", data={"kind": "id_front"}, headers=borrower
    )
    assert missing_file.status_code == 422


def test_incomplete_submission_lists_missing(client: TestClient, borrower: dict[str, str]) -> None:
    response = client.post("/v1/me/identity/submission", headers=borrower)
    assert response.status_code == 422
    assert response.json()["error"] == "identity_incomplete"
    assert response.json()["missing"] == ["details", "id_front", "id_back", "onboarding"]
    assert response.json()["detail"]


def test_bad_details_are_422(client: TestClient, borrower: dict[str, str]) -> None:
    bad = client.put("/v1/me/identity", json={**DETAILS, "nin": "CM1"}, headers=borrower)
    assert (bad.status_code, bad.json()["error"]) == (422, "domain_rule_violation")
    assert "nin" in bad.json()["detail"]
    numeric = client.put(
        "/v1/me/identity", json={**DETAILS, "card_number": 12345678}, headers=borrower
    )
    assert numeric.status_code == 422


def test_edits_are_locked_while_pending(client: TestClient, borrower: dict[str, str]) -> None:
    submit_identity(client, borrower)
    put = client.put("/v1/me/identity", json=DETAILS, headers=borrower)
    assert (put.status_code, put.json()["error"]) == (409, "identity_locked")
    up = upload(client, borrower, "id_front", image_bytes())
    assert (up.status_code, up.json()["error"]) == (409, "identity_locked")


def test_rejected_identity_can_be_resubmitted(client: TestClient, borrower: dict[str, str]) -> None:
    submit_identity(client, borrower)
    me_id = account_id(client, borrower)
    rejected = decide_identity(client, me_id, "reject", "NAME_MISMATCH")
    assert rejected.status_code == 200

    view = client.get("/v1/me/identity", headers=borrower).json()
    assert view["status"] == "rejected"
    assert "name" in view["rejection_reason"].lower()
    assert "Photos match" not in str(view)  # never the officer's note

    assert client.put("/v1/me/identity", json=DETAILS, headers=borrower).json()["status"] == (
        "in_progress"
    )
    again = client.post("/v1/me/identity/submission", headers=borrower)
    assert again.json()["status"] == "pending"


def test_staff_cannot_use_borrower_endpoints(client: TestClient) -> None:
    response = client.get("/v1/me/identity", headers=OFFICER)
    assert (response.status_code, response.json()["error"]) == (403, "account_required")
    assert client.get("/v1/me/identity").status_code == 401


# --- Staff endpoints -----------------------------------------------------------------------


def test_review_queue_detail_and_document(client: TestClient, borrower: dict[str, str]) -> None:
    submit_identity(client, borrower)
    me_id = account_id(client, borrower)

    queue = client.get("/v1/identity-reviews?status=pending", headers=AUDITOR)
    assert queue.status_code == 200
    assert set(queue.json()) == {"items", "next_cursor"}
    [item] = queue.json()["items"]
    assert set(item) == REVIEW_FIELDS
    assert (item["account_id"], item["nin"], item["full_name"]) == (
        me_id,
        "CF90012345678A",
        ONBOARDING["full_name"],
    )
    assert client.get(f"/v1/identity-reviews/{me_id}", headers=AUDITOR).json() == item

    image = client.get(f"/v1/identity-reviews/{me_id}/documents/id_front", headers=OFFICER)
    assert image.status_code == 200
    assert image.headers["content-type"] == "image/jpeg"
    assert image.headers["Cache-Control"] == "no-store"
    assert image.content.startswith(b"\xff\xd8\xff")

    missing = client.get(f"/v1/identity-reviews/{me_id}/documents/selfie", headers=OFFICER)
    assert missing.status_code == 404
    assert client.get("/v1/identity-reviews?status=nope", headers=OFFICER).status_code == 422


def test_decision_needs_an_idempotency_key_and_replays(
    client: TestClient, borrower: dict[str, str]
) -> None:
    submit_identity(client, borrower)
    me_id = account_id(client, borrower)
    body = {"outcome": "verify", "reason_code": "ID_OK", "note": ""}

    assert (
        client.post(
            f"/v1/identity-reviews/{me_id}/decision", json=body, headers=OFFICER
        ).status_code
        == 422
    )
    first = decide_identity(client, me_id)
    assert (first.status_code, first.json()["status"], first.json()["decided_by"]) == (
        200,
        "verified",
        "officer-1",
    )
    assert decide_identity(client, me_id).json() == first.json()
    conflict = decide_identity(client, me_id, "reject", "ID_UNREADABLE")
    assert (conflict.status_code, conflict.json()["error"]) == (409, "idempotency_conflict")
    again = decide_identity(client, me_id, key="identity-decision-2")
    assert (again.status_code, again.json()["error"]) == (409, "state_conflict")
    wrong = decide_identity(client, me_id, "reject", "ID_OK", key="identity-decision-3")
    assert wrong.status_code == 422


def test_borrowers_cannot_reach_staff_endpoints(
    client: TestClient, borrower: dict[str, str]
) -> None:
    submit_identity(client, borrower)
    me_id = account_id(client, borrower)
    staff_calls = [
        client.get("/v1/identity-reviews", headers=borrower),
        client.get(f"/v1/identity-reviews/{me_id}", headers=borrower),
        client.get(f"/v1/identity-reviews/{me_id}/documents/id_front", headers=borrower),
        decide_identity(client, me_id, headers=borrower),
    ]
    assert [r.status_code for r in staff_calls] == [403, 403, 403, 403]
    assert client.get("/v1/me/identity", headers=borrower).json()["status"] == "pending"


@pytest.mark.parametrize("headers", [AUDITOR, PRODUCT], ids=["auditor", "product_manager"])
def test_document_bytes_and_decisions_are_for_deciders_only(
    client: TestClient, borrower: dict[str, str], headers: dict[str, str]
) -> None:
    submit_identity(client, borrower)
    me_id = account_id(client, borrower)
    image = client.get(f"/v1/identity-reviews/{me_id}/documents/id_front", headers=headers)
    assert image.status_code == 403
    assert decide_identity(client, me_id, headers=headers).status_code == 403
    assert (
        client.get(f"/v1/identity-reviews/{me_id}", headers=MANAGER).json()["status"] == "pending"
    )


# --- Origination gates ----------------------------------------------------------------------


def test_applying_requires_a_submitted_identity(
    client: TestClient, borrower: dict[str, str]
) -> None:
    blocked = apply(client, borrower)
    assert (blocked.status_code, blocked.json()["error"]) == (403, "identity_not_submitted")

    submit_identity(client, borrower)
    created = apply(client, borrower)
    assert created.status_code == 201
    applicant = created.json()["applicant"]
    # Copied from the account, not typed in the application.
    assert (applicant["nin"], applicant["date_of_birth"], applicant["mobile_money_number"]) == (
        DETAILS["nin"],
        DETAILS["date_of_birth"],
        ONBOARDING["mobile_money_number"],
    )


def test_approval_is_blocked_until_the_identity_is_verified(
    client: TestClient, borrower: dict[str, str]
) -> None:
    submit_identity(client, borrower)
    app_id = apply(client, borrower).json()["id"]

    def approve(key: str) -> Any:
        return client.post(
            f"/v1/loan-applications/{app_id}/decision",
            json={"outcome": "approve", "reason_codes": ["A01"], "note": ""},
            headers={**OFFICER, "Idempotency-Key": key},
        )

    blocked = approve("approve-key-1")
    assert (blocked.status_code, blocked.json()["error"]) == (409, "identity_not_verified")
    assert client.get(f"/v1/loan-applications/{app_id}", headers=OFFICER).json()["status"] == (
        "submitted"
    )

    assert decide_identity(client, account_id(client, borrower)).status_code == 200
    approved = approve("approve-key-2")
    assert (approved.status_code, approved.json()["status"]) == (200, "approved")
