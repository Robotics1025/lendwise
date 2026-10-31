"""Identity verification domain rules (ADR 0006, contract "Identity verification")."""

from __future__ import annotations

from datetime import UTC, date, datetime
from uuid import uuid4

import pytest

from lending.identity.domain.review_codes import ReviewCodeCatalog
from lending.identity.domain.verification import (
    ContentType,
    DocumentKind,
    IdentityDetails,
    IdentityDocument,
    IdentityIncomplete,
    IdentityLocked,
    IdentityStatus,
    IdentityVerification,
    ImageType,
    InvalidIdentity,
    Review,
    ReviewOutcome,
    detect_image_type,
    is_pdf,
)
from lending.shared.domain.model import StateConflict
from tests.support import load_config

AT = datetime(2026, 10, 1, 9, 0, tzinfo=UTC)
TODAY = date(2026, 10, 1)


def details(**overrides: object) -> IdentityDetails:
    fields: dict[str, object] = {
        "nin": "CF90012345678A",
        "card_number": "012345678",
        "date_of_birth": "1990-05-17",
    }
    fields.update(overrides)
    return IdentityDetails.parse(**fields)  # type: ignore[arg-type]


def document(kind: DocumentKind) -> IdentityDocument:
    return IdentityDocument(
        kind=kind,
        storage_key=f"{uuid4()}/{uuid4()}",
        uploaded_at=AT,
        size_bytes=1000,
        width=800,
        height=600,
        sha256="0" * 64,
    )


def review(outcome: ReviewOutcome = ReviewOutcome.VERIFY, code: str = "ID_OK") -> Review:
    return Review(outcome, code, "note", "officer-1", AT)


def complete() -> IdentityVerification:
    verification = IdentityVerification(uuid4())
    verification.save_details(details())
    verification.attach(document(DocumentKind.ID_FRONT))
    verification.attach(document(DocumentKind.ID_BACK))
    return verification


def pending() -> IdentityVerification:
    verification = complete()
    assert verification.submit(at=AT, require_selfie=False)
    return verification


# --- Details -------------------------------------------------------------------------------


def test_details_are_normalised_to_upper_case_and_trimmed() -> None:
    parsed = details(nin=" cm90012345678a ", card_number=" 012345678 ")
    assert (parsed.nin, parsed.card_number) == ("CM90012345678A", "012345678")
    assert parsed.date_of_birth == date(1990, 5, 17)


@pytest.mark.parametrize(
    "nin",
    [
        "CM9001234567",  # 12 characters
        "CM90012345678AB",  # 15 characters
        "CA90012345678A",  # second letter must be M or F
        "XM90012345678A",  # must start with C
        "CM9001234567-A",  # punctuation
        "",
    ],
)
def test_nin_must_match_the_national_id_format(nin: str) -> None:
    with pytest.raises(InvalidIdentity, match="nin"):
        details(nin=nin)


@pytest.mark.parametrize("card", ["01234567", "0123456789", "01234567A", ""])
def test_card_number_is_nine_digits(card: str) -> None:
    with pytest.raises(InvalidIdentity, match="card_number"):
        details(card_number=card)


@pytest.mark.parametrize("dob", ["1990-02-30", "17/05/1990", "1990-5-17", "", "19900517"])
def test_date_of_birth_must_be_an_iso_date(dob: str) -> None:
    with pytest.raises(InvalidIdentity, match="date_of_birth"):
        details(date_of_birth=dob)


@pytest.mark.parametrize(
    ("dob", "day", "ok"),
    [
        ("2008-10-01", TODAY, True),  # 18th birthday today
        ("2008-10-02", TODAY, False),  # still 17
        ("1950-10-02", TODAY, True),  # 75
        ("1950-10-02", date(2026, 10, 2), False),  # 76 from today
    ],
)
def test_age_must_be_18_to_75(dob: str, day: date, ok: bool) -> None:
    parsed = details(date_of_birth=dob)
    if ok:
        parsed.check_age(day)
    else:
        with pytest.raises(InvalidIdentity, match="age"):
            parsed.check_age(day)


def test_masks_keep_only_the_last_characters() -> None:
    parsed = details()
    assert parsed.nin_masked == "**********678A"
    assert parsed.card_number_masked == "******678"


# --- Magic bytes ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("data", "expected"),
    [
        (b"\xff\xd8\xff\xe0rest", ImageType.JPEG),
        (b"\x89PNG\r\n\x1a\nrest", ImageType.PNG),
        (b"RIFF\x00\x00\x00\x00WEBPVP8 ", ImageType.WEBP),
        (b"GIF89a....", None),
        (b"%PDF-1.7", None),
        (b"RIFF\x00\x00\x00\x00WAVE", None),
        (b"", None),
    ],
)
def test_image_type_comes_from_magic_bytes(data: bytes, expected: ImageType | None) -> None:
    assert detect_image_type(data) == expected


# --- Status flow ---------------------------------------------------------------------------


def test_new_identity_is_not_started_and_any_change_makes_it_in_progress() -> None:
    verification = IdentityVerification(uuid4())
    assert verification.status is IdentityStatus.NOT_STARTED
    verification.attach(document(DocumentKind.SELFIE))
    assert verification.status is IdentityStatus.IN_PROGRESS


def test_submit_lists_everything_missing() -> None:
    verification = IdentityVerification(uuid4())
    with pytest.raises(IdentityIncomplete) as error:
        verification.submit(at=AT, require_selfie=True, also_missing=("onboarding",))
    assert error.value.missing == ("details", "id_front", "id_back", "selfie", "onboarding")


def test_selfie_is_needed_only_when_required() -> None:
    verification = complete()
    with pytest.raises(IdentityIncomplete) as error:
        verification.submit(at=AT, require_selfie=True)
    assert error.value.missing == ("selfie",)
    assert verification.submit(at=AT, require_selfie=False)
    assert (verification.status, verification.submitted_at) == (IdentityStatus.PENDING, AT)


def test_attaching_replaces_the_earlier_image_of_the_same_kind() -> None:
    verification = IdentityVerification(uuid4())
    first = document(DocumentKind.ID_FRONT)
    assert verification.attach(first) is None
    assert verification.attach(document(DocumentKind.ID_FRONT)) == first


def test_edits_are_locked_while_pending() -> None:
    verification = pending()
    with pytest.raises(IdentityLocked):
        verification.save_details(details())
    with pytest.raises(IdentityLocked):
        verification.attach(document(DocumentKind.ID_FRONT))
    assert verification.status is IdentityStatus.PENDING


def test_submitting_again_while_pending_changes_nothing() -> None:
    verification = pending()
    assert verification.submit(at=datetime(2026, 10, 2, tzinfo=UTC), require_selfie=False) is False
    assert verification.submitted_at == AT


def test_verified_identity_is_locked() -> None:
    verification = pending()
    verification.decide(review())
    assert verification.status is IdentityStatus.VERIFIED
    with pytest.raises(IdentityLocked):
        verification.save_details(details())
    with pytest.raises(IdentityLocked):
        verification.submit(at=AT, require_selfie=False)


def test_rejected_identity_can_be_corrected_and_resubmitted() -> None:
    verification = pending()
    verification.decide(review(ReviewOutcome.REJECT, "ID_UNREADABLE"))
    assert verification.status is IdentityStatus.REJECTED

    verification.attach(document(DocumentKind.ID_FRONT))
    assert verification.status is IdentityStatus.IN_PROGRESS
    # The rejection stays on record until the new submission.
    assert verification.review is not None

    later = datetime(2026, 10, 3, tzinfo=UTC)
    assert verification.submit(at=later, require_selfie=False)
    assert (verification.status, verification.submitted_at, verification.review) == (
        IdentityStatus.PENDING,
        later,
        None,
    )


@pytest.mark.parametrize("status", ["not_started", "in_progress", "verified", "rejected"])
def test_only_pending_identities_can_be_decided(status: str) -> None:
    verification = complete()
    verification.status = IdentityStatus(status)
    with pytest.raises(StateConflict):
        verification.decide(review())


def test_review_note_is_bounded() -> None:
    with pytest.raises(InvalidIdentity, match="note"):
        Review(ReviewOutcome.REJECT, "ID_UNREADABLE", "x" * 1001, "officer-1", AT)


# --- Reason codes --------------------------------------------------------------------------


def catalog() -> ReviewCodeCatalog:
    return ReviewCodeCatalog.from_dict(load_config("identity_reason_codes.json"))


def test_catalogue_is_a_draft_with_the_contract_codes() -> None:
    codes = catalog()
    assert codes.status.startswith("draft")
    assert {c.code for c in codes.codes} == {
        "ID_OK",
        "ID_UNREADABLE",
        "ID_DETAILS_MISMATCH",
        "NAME_MISMATCH",
        "SELFIE_MISMATCH",
        "ID_EXPIRED_OR_INVALID",
    }
    assert all(c.borrower_text for c in codes.codes)


def test_codes_must_match_the_outcome() -> None:
    codes = catalog()
    assert codes.check(ReviewOutcome.VERIFY, "ID_OK").code == "ID_OK"
    with pytest.raises(InvalidIdentity, match="outcome"):
        codes.check(ReviewOutcome.VERIFY, "ID_UNREADABLE")
    with pytest.raises(InvalidIdentity, match="outcome"):
        codes.check(ReviewOutcome.REJECT, "ID_OK")
    with pytest.raises(InvalidIdentity, match="unknown"):
        codes.check(ReviewOutcome.REJECT, "R01")


# --- Optional documents: profile photo and income proof ------------------------------------


def pdf_document(
    kind: DocumentKind = DocumentKind.INCOME_PROOF, **overrides: object
) -> IdentityDocument:
    fields: dict[str, object] = {
        "kind": kind,
        "storage_key": f"{uuid4()}/{uuid4()}",
        "uploaded_at": AT,
        "size_bytes": 1000,
        "width": None,
        "height": None,
        "sha256": "0" * 64,
        "content_type": ContentType.PDF,
    }
    fields.update(overrides)
    return IdentityDocument(**fields)  # type: ignore[arg-type]


def test_pdfs_are_recognised_by_their_leading_bytes() -> None:
    assert is_pdf(b"%PDF-1.7\n...")
    assert not is_pdf(b"hello %PDF-1.7")
    assert detect_image_type(b"%PDF-1.7") is None


def test_an_income_proof_may_be_a_pdf_without_dimensions() -> None:
    doc = pdf_document()
    assert (doc.content_type, doc.width, doc.height) == (ContentType.PDF, None, None)


@pytest.mark.parametrize(
    "kind",
    [DocumentKind.ID_FRONT, DocumentKind.ID_BACK, DocumentKind.SELFIE, DocumentKind.PROFILE_PHOTO],
)
def test_other_kinds_cannot_be_pdfs(kind: DocumentKind) -> None:
    with pytest.raises(InvalidIdentity, match="must be an image"):
        pdf_document(kind)


def test_a_pdf_has_no_dimensions_and_an_image_needs_them() -> None:
    with pytest.raises(InvalidIdentity, match="no pixel dimensions"):
        pdf_document(width=800, height=600)
    with pytest.raises(InvalidIdentity, match="dimensions must be positive"):
        pdf_document(content_type=ContentType.JPEG)


def test_optional_documents_are_never_missing() -> None:
    verification = IdentityVerification(uuid4())
    assert verification.missing(require_selfie=True) == ("details", "id_front", "id_back", "selfie")
    verification.attach(document(DocumentKind.PROFILE_PHOTO))
    verification.attach(pdf_document())
    assert verification.missing(require_selfie=False) == ("details", "id_front", "id_back")
