"""Identity verification helpers: test images, service wiring, and the HTTP KYC flow.

All identity data here is fake. Images are generated, never real ID documents.
"""

from __future__ import annotations

import io
from collections.abc import Callable
from typing import Any

from fastapi.testclient import TestClient
from PIL import Image

from lending.identity.application.ports import DocumentStore, UnitOfWork
from lending.identity.application.settings import KycSettings
from lending.identity.application.verification_service import IdentityVerificationService
from lending.identity.domain.review_codes import ReviewCodeCatalog
from lending.identity.infrastructure.documents import (
    EncryptedDocumentStore,
    InMemoryDocumentStore,
    generate_key,
)
from lending.identity.infrastructure.images import PillowImageSanitizer
from lending.identity.infrastructure.verifiers import ManualReviewVerifier
from tests.support import ONBOARDING_CONSENTS, ONBOARDING_PROFILE, FixedClock, load_config

OFFICER = {"X-Dev-Actor-Id": "officer-1", "X-Dev-Actor-Roles": "loan_officer"}
ONBOARDING = {
    "full_name": "Amina Nakato",
    "mobile_money_number": "256772123456",
    "consents": ONBOARDING_CONSENTS,
    "profile": ONBOARDING_PROFILE,
}
# Fake details: a valid shape, not a real person. Born 1990-05-17 (age 36 in October 2026).
DETAILS = {"nin": "CF90012345678A", "card_number": "012345678", "date_of_birth": "1990-05-17"}
BACK = (60, 80, 100)  # a colour for the back of the ID, so it differs from the front
SELFIE = (200, 170, 150)
GPS_TAG = 0x8825
CAMERA_MAKE_TAG = 0x010F


def image_bytes(
    fmt: str = "JPEG",
    size: tuple[int, int] = (800, 600),
    *,
    exif: bool = False,
    color: tuple[int, int, int] = (120, 140, 160),
) -> bytes:
    """A generated image. With `exif`, it carries a camera make and GPS position.

    Give each document kind its own `color`: one identity may not hold the same image twice.
    """
    image = Image.new("RGB", size, color)
    out = io.BytesIO()
    if exif:
        data = Image.Exif()
        data[CAMERA_MAKE_TAG] = "TestCam"
        data[GPS_TAG] = {1: "N", 2: (0.0, 19.0, 0.0), 3: "E", 4: (32.0, 35.0, 0.0)}
        image.save(out, format=fmt, exif=data.tobytes())
    else:
        image.save(out, format=fmt)
    return out.getvalue()


def review_codes() -> ReviewCodeCatalog:
    return ReviewCodeCatalog.from_dict(load_config("identity_reason_codes.json"))


def encrypted_memory_store() -> tuple[EncryptedDocumentStore, InMemoryDocumentStore]:
    raw = InMemoryDocumentStore()
    return EncryptedDocumentStore(raw, generate_key()), raw


def make_verification_service(
    uow_factory: Callable[[], UnitOfWork],
    clock: FixedClock,
    documents: DocumentStore | None = None,
    *,
    require_selfie: bool = False,
) -> IdentityVerificationService:
    return IdentityVerificationService(
        uow_factory=uow_factory,
        clock=clock,
        documents=documents if documents is not None else encrypted_memory_store()[0],
        images=PillowImageSanitizer(),
        verifier=ManualReviewVerifier(),
        reason_codes=review_codes(),
        settings=KycSettings(require_selfie=require_selfie),
    )


def upload(
    client: TestClient, headers: dict[str, str], kind: str, data: bytes, name: str = "id.jpg"
) -> Any:
    return client.post(
        "/v1/me/identity/documents",
        data={"kind": kind},
        files={"file": (name, data, "image/jpeg")},
        headers=headers,
    )


def prove_phone(client: TestClient, borrower: dict[str, str]) -> None:
    """An email borrower proves the onboarding number by fake SMS, as a loan needs (ADR 0022).

    Skipped for phone sign-in accounts (already proven) and apps without an SMS verifier.
    """
    me = client.get("/v1/me", headers=borrower).json()
    if me.get("phone_number") is not None:
        return
    proof = client.post(
        "/v1/me/phone-verification",
        json={"id_token": f"dev-sms:+{ONBOARDING['mobile_money_number']}"},
        headers=borrower,
    )
    assert proof.status_code in (200, 503), proof.text


def submit_identity(client: TestClient, borrower: dict[str, str]) -> dict[str, Any]:
    """Onboard, enter details, upload both sides of the ID and submit. Returns the IdentityView."""
    assert client.post("/v1/me/onboarding", json=ONBOARDING, headers=borrower).status_code == 200
    prove_phone(client, borrower)
    assert client.put("/v1/me/identity", json=DETAILS, headers=borrower).status_code == 200
    assert upload(client, borrower, "id_front", image_bytes()).status_code == 201
    assert upload(client, borrower, "id_back", image_bytes(color=BACK)).status_code == 201
    submitted = client.post("/v1/me/identity/submission", headers=borrower)
    assert submitted.status_code == 200, submitted.text
    body: dict[str, Any] = submitted.json()
    return body


def decide_identity(
    client: TestClient,
    account_id: str,
    outcome: str = "verify",
    code: str | None = None,
    key: str = "identity-decision-1",
    headers: dict[str, str] = OFFICER,
) -> Any:
    reason = code or ("ID_OK" if outcome == "verify" else "ID_UNREADABLE")
    return client.post(
        f"/v1/identity-reviews/{account_id}/decision",
        json={"outcome": outcome, "reason_code": reason, "note": "Photos match the details"},
        headers={**headers, "Idempotency-Key": key},
    )


def verify_identity(client: TestClient, borrower: dict[str, str]) -> str:
    """Take a signed-in borrower through KYC to `verified`. Returns the account id."""
    submit_identity(client, borrower)
    account_id: str = client.get("/v1/me", headers=borrower).json()["id"]
    decided = decide_identity(client, account_id)
    assert decided.status_code == 200, decided.text
    return account_id
