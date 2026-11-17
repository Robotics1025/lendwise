"""Identity verification through the application service, in memory and on PostgreSQL.

Every test runs against both stores (see the `identity_uow` fixture).
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest

from lending.identity.application.errors import (
    AccountRequired,
    DocumentUnreadable,
    FileTooLarge,
    IdentityIncompleteError,
    IdentityLockedError,
    ImageTooSmall,
    UnsupportedImage,
)
from lending.identity.application.ports import Assessment, SubmittedIdentity, UnitOfWork
from lending.identity.application.service import IdentityService
from lending.identity.application.settings import KycSettings
from lending.identity.application.verification_service import (
    DecideIdentity,
    IdentityVerificationService,
)
from lending.identity.domain.account import Account, BorrowerProfile
from lending.identity.domain.verification import InvalidIdentity, ReviewOutcome
from lending.identity.infrastructure.documents import InMemoryDocumentStore
from lending.identity.infrastructure.images import PillowImageSanitizer
from lending.shared.application.errors import (
    IdempotencyConflict,
    InvalidRequest,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.security import Actor, Role
from lending.shared.domain.model import StateConflict
from tests.support import ONBOARDING_CONSENTS, ONBOARDING_PROFILE, FixedClock, load_config
from tests.support_kyc import (
    BACK,
    DETAILS,
    SELFIE,
    encrypted_memory_store,
    image_bytes,
    make_verification_service,
    review_codes,
)

OFFICER = Actor("officer-1", frozenset({Role.LOAN_OFFICER}))
MANAGER = Actor("manager-1", frozenset({Role.CREDIT_MANAGER}))
AUDITOR = Actor("auditor-1", frozenset({Role.AUDITOR}))
PHOTO = image_bytes()
BACK_PHOTO = image_bytes(color=BACK)
SELFIE_PHOTO = image_bytes(color=SELFIE)
CONSENTS = ONBOARDING_CONSENTS


def new_borrower(
    uow_factory: Callable[[], UnitOfWork],
    clock: FixedClock,
    email: str = "amina@example.com",
    *,
    onboard: bool = True,
) -> Actor:
    account = Account(
        id=uuid4(),
        email=email,
        email_verified=True,
        roles=frozenset({"borrower"}),
        created_at=clock.now(),
    )
    if onboard:
        account.complete_onboarding(
            full_name="Amina Nakato",
            mobile_money_number="256772123456",
            consents=CONSENTS,
            notice_versions=load_config("consents.json")["notices"],
            profile=BorrowerProfile.parse(ONBOARDING_PROFILE),
            at=clock.now(),
        )
    with uow_factory() as uow:
        uow.accounts.add(account)
        uow.commit()
    return Actor(str(account.id), frozenset({Role.BORROWER}))


@pytest.fixture
def raw_store() -> InMemoryDocumentStore:
    return InMemoryDocumentStore()


@pytest.fixture
def kyc(
    identity_uow: Callable[[], UnitOfWork], clock: FixedClock, raw_store: InMemoryDocumentStore
) -> IdentityVerificationService:
    from lending.identity.infrastructure.documents import EncryptedDocumentStore, generate_key

    return make_verification_service(
        identity_uow, clock, EncryptedDocumentStore(raw_store, generate_key())
    )


@pytest.fixture
def borrower(identity_uow: Callable[[], UnitOfWork], clock: FixedClock) -> Actor:
    return new_borrower(identity_uow, clock)


def unique_details(n: int) -> dict[str, str]:
    """Fake details for the n-th borrower: one NIN and card per account (ADR 0022)."""
    return {**DETAILS, "nin": f"CF900123456{n:02d}A", "card_number": f"1{n:08d}"}


def fill(
    kyc: IdentityVerificationService, borrower: Actor, details: dict[str, str] = DETAILS
) -> None:
    kyc.save_details(borrower, **details)
    kyc.upload_document(borrower, kind="id_front", data=PHOTO)
    kyc.upload_document(borrower, kind="id_back", data=BACK_PHOTO)


def submitted(
    kyc: IdentityVerificationService, borrower: Actor, details: dict[str, str] = DETAILS
) -> None:
    fill(kyc, borrower, details)
    assert kyc.submit(borrower).status == "pending"


def decide(
    kyc: IdentityVerificationService,
    borrower: Actor,
    outcome: str = "verify",
    code: str = "ID_OK",
    key: str = "decide-0001",
    actor: Actor = OFFICER,
) -> object:
    return kyc.decide(
        actor,
        DecideIdentity(
            idempotency_key=key,
            account_id=borrower.id,
            outcome=outcome,
            reason_code=code,
            note="Officer note, internal",
        ),
    )


def audit_actions(uow_factory: Callable[[], UnitOfWork], borrower: Actor) -> list[str]:
    with uow_factory() as uow:
        return [e.action for e in uow.audit.for_account(UUID(borrower.id))]


# --- Borrower flow -------------------------------------------------------------------------


def test_new_borrower_has_not_started(kyc: IdentityVerificationService, borrower: Actor) -> None:
    view = kyc.view(borrower)
    assert (view.status, view.documents, view.nin_masked, view.selfie_required) == (
        "not_started",
        (),
        None,
        False,
    )


def test_details_then_documents_then_submission(
    kyc: IdentityVerificationService, borrower: Actor, clock: FixedClock
) -> None:
    saved = kyc.save_details(
        borrower, nin="cf90012345678a", card_number="012345678", date_of_birth="1990-05-17"
    )
    assert (saved.status, saved.nin_masked, saved.card_number_masked, saved.date_of_birth) == (
        "in_progress",
        "**********678A",
        "******678",
        "1990-05-17",
    )
    kyc.upload_document(borrower, kind="id_front", data=PHOTO)
    view = kyc.upload_document(borrower, kind="id_back", data=image_bytes("PNG", color=BACK))
    assert [d.kind for d in view.documents] == ["id_front", "id_back"]
    assert view.documents[0].uploaded_at == clock.now().isoformat()

    done = kyc.submit(borrower)

    assert (done.status, done.submitted_at, done.decided_at) == (
        "pending",
        clock.now().isoformat(),
        None,
    )


def test_submission_lists_what_is_missing(
    kyc: IdentityVerificationService, identity_uow: Callable[[], UnitOfWork], clock: FixedClock
) -> None:
    not_onboarded = new_borrower(identity_uow, clock, "late@example.com", onboard=False)
    kyc.upload_document(not_onboarded, kind="id_back", data=BACK_PHOTO)
    with pytest.raises(IdentityIncompleteError) as error:
        kyc.submit(not_onboarded)
    assert error.value.missing == ("details", "id_front", "onboarding")
    assert error.value.extra() == {"missing": ["details", "id_front", "onboarding"]}


def test_selfie_required_by_configuration(
    identity_uow: Callable[[], UnitOfWork], clock: FixedClock, borrower: Actor
) -> None:
    kyc = make_verification_service(identity_uow, clock, require_selfie=True)
    fill(kyc, borrower)
    assert kyc.view(borrower).selfie_required is True
    with pytest.raises(IdentityIncompleteError) as error:
        kyc.submit(borrower)
    assert error.value.missing == ("selfie",)
    kyc.upload_document(borrower, kind="selfie", data=SELFIE_PHOTO)
    assert kyc.submit(borrower).status == "pending"


def test_age_is_counted_in_kampala(
    kyc: IdentityVerificationService, borrower: Actor, clock: FixedClock
) -> None:
    # 22:00 UTC on 30 Sep is already 1 Oct in Kampala (UTC+3): the 18th birthday.
    clock.current = datetime(2026, 9, 30, 22, 0, tzinfo=UTC)
    view = kyc.save_details(borrower, **{**DETAILS, "date_of_birth": "2008-10-01"})
    assert view.date_of_birth == "2008-10-01"
    clock.current = datetime(2026, 9, 30, 20, 0, tzinfo=UTC)  # 23:00 on 30 Sep in Kampala
    with pytest.raises(InvalidIdentity, match="age"):
        kyc.save_details(borrower, **{**DETAILS, "date_of_birth": "2008-10-01"})


@pytest.mark.parametrize(
    "fields",
    [
        {"nin": "CM123"},
        {"card_number": "12345"},
        {"date_of_birth": "1990-13-01"},
        {"date_of_birth": "2015-01-01"},
    ],
)
def test_invalid_details_are_rejected_and_nothing_is_saved(
    kyc: IdentityVerificationService, borrower: Actor, fields: dict[str, str]
) -> None:
    with pytest.raises(InvalidIdentity):
        kyc.save_details(borrower, **{**DETAILS, **fields})
    assert kyc.view(borrower).status == "not_started"


# --- Uploads -------------------------------------------------------------------------------


def test_oversized_file_is_rejected(kyc: IdentityVerificationService, borrower: Actor) -> None:
    too_big = PHOTO + b"\x00" * (5 * 1024 * 1024 + 1 - len(PHOTO))
    with pytest.raises(FileTooLarge):
        kyc.upload_document(borrower, kind="id_front", data=too_big)
    assert kyc.view(borrower).documents == ()


def test_png_disguised_as_jpeg_is_detected_by_its_bytes(
    kyc: IdentityVerificationService, borrower: Actor, raw_store: InMemoryDocumentStore
) -> None:
    # The service never sees a file name or content type; only the bytes decide.
    view = kyc.upload_document(borrower, kind="id_front", data=image_bytes("PNG"))
    assert [d.kind for d in view.documents] == ["id_front"]
    stored = kyc.read_document(OFFICER, borrower.id, "id_front")
    assert stored.content_type == "image/jpeg"
    assert stored.data.startswith(b"\xff\xd8\xff")  # stored as a re-encoded JPEG


@pytest.mark.parametrize(
    "data", [b"GIF89a" + b"\x00" * 100, b"%PDF-1.7 not an image", b"\x89PNG\r\n\x1a\ngarbage"]
)
def test_non_images_are_unsupported(
    kyc: IdentityVerificationService, borrower: Actor, data: bytes
) -> None:
    with pytest.raises(UnsupportedImage):
        kyc.upload_document(borrower, kind="id_front", data=data)


@pytest.mark.parametrize("size", [(599, 900), (900, 599)])
def test_short_side_must_be_600_px(
    kyc: IdentityVerificationService, borrower: Actor, size: tuple[int, int]
) -> None:
    with pytest.raises(ImageTooSmall):
        kyc.upload_document(borrower, kind="id_front", data=image_bytes(size=size))


def test_images_are_stored_encrypted_without_metadata(
    kyc: IdentityVerificationService, borrower: Actor, raw_store: InMemoryDocumentStore
) -> None:
    kyc.upload_document(borrower, kind="id_front", data=image_bytes(exif=True))

    [ciphertext] = raw_store.blobs.values()
    assert not ciphertext.startswith(b"\xff\xd8") and b"TestCam" not in ciphertext
    plain = kyc.read_document(OFFICER, borrower.id, "id_front").data
    assert b"TestCam" not in plain and b"Exif" not in plain


PDF = b"%PDF-1.4\n%fake payslip, not a real document\n%%EOF\n"


def test_an_income_proof_pdf_is_stored_encrypted_as_sent(
    kyc: IdentityVerificationService, borrower: Actor, raw_store: InMemoryDocumentStore
) -> None:
    view = kyc.upload_document(borrower, kind="income_proof", data=PDF)
    assert [(d.kind, d.content_type) for d in view.documents] == [
        ("income_proof", "application/pdf")
    ]
    [ciphertext] = raw_store.blobs.values()
    assert b"payslip" not in ciphertext
    stored = kyc.read_document(OFFICER, borrower.id, "income_proof")
    assert (stored.data, stored.content_type) == (PDF, "application/pdf")


@pytest.mark.parametrize("kind", ["id_front", "id_back", "selfie", "profile_photo"])
def test_only_income_proof_may_be_a_pdf(
    kyc: IdentityVerificationService, borrower: Actor, kind: str
) -> None:
    with pytest.raises(UnsupportedImage, match="must be a JPEG, PNG or WebP image"):
        kyc.upload_document(borrower, kind=kind, data=PDF)


def test_a_profile_photo_follows_the_image_rules(
    kyc: IdentityVerificationService, borrower: Actor
) -> None:
    with pytest.raises(ImageTooSmall):
        kyc.upload_document(borrower, kind="profile_photo", data=image_bytes(size=(500, 500)))
    view = kyc.upload_document(borrower, kind="profile_photo", data=image_bytes(exif=True))
    assert [(d.kind, d.content_type) for d in view.documents] == [("profile_photo", "image/jpeg")]
    stored = kyc.read_document(OFFICER, borrower.id, "profile_photo")
    assert b"TestCam" not in stored.data


def test_replacing_a_pdf_income_proof_with_a_photo(
    kyc: IdentityVerificationService, borrower: Actor, raw_store: InMemoryDocumentStore
) -> None:
    kyc.upload_document(borrower, kind="income_proof", data=PDF)
    kyc.upload_document(borrower, kind="income_proof", data=PHOTO)
    assert len(raw_store.blobs) == 1
    assert kyc.read_document(OFFICER, borrower.id, "income_proof").content_type == "image/jpeg"


def test_replacing_a_document_deletes_the_old_blob(
    kyc: IdentityVerificationService, borrower: Actor, raw_store: InMemoryDocumentStore
) -> None:
    kyc.upload_document(borrower, kind="id_front", data=PHOTO)
    [first_key] = raw_store.blobs
    kyc.upload_document(borrower, kind="id_front", data=image_bytes("PNG"))
    assert list(raw_store.blobs) != [first_key] and len(raw_store.blobs) == 1


# --- Locking and resubmission --------------------------------------------------------------


def test_edits_are_locked_while_pending(
    kyc: IdentityVerificationService, borrower: Actor, raw_store: InMemoryDocumentStore
) -> None:
    submitted(kyc, borrower)
    blobs = dict(raw_store.blobs)

    with pytest.raises(IdentityLockedError):
        kyc.save_details(borrower, **DETAILS)
    with pytest.raises(IdentityLockedError):
        kyc.upload_document(borrower, kind="id_front", data=PHOTO)

    assert kyc.view(borrower).status == "pending"
    assert raw_store.blobs == blobs  # nothing new was stored
    assert kyc.submit(borrower).status == "pending"  # resubmitting is a no-op


def test_verified_identity_is_locked(kyc: IdentityVerificationService, borrower: Actor) -> None:
    submitted(kyc, borrower)
    decide(kyc, borrower)
    with pytest.raises(IdentityLockedError):
        kyc.save_details(borrower, **DETAILS)
    with pytest.raises(IdentityLockedError):
        kyc.submit(borrower)


def test_rejected_identity_can_be_corrected_and_resubmitted(
    kyc: IdentityVerificationService, borrower: Actor, clock: FixedClock
) -> None:
    submitted(kyc, borrower)
    decide(kyc, borrower, "reject", "ID_UNREADABLE")

    rejected = kyc.view(borrower)
    assert rejected.status == "rejected"
    assert rejected.rejection_reason == review_codes().get("ID_UNREADABLE").borrower_text  # type: ignore[union-attr]
    assert "Officer note" not in str(rejected)

    clock.current += timedelta(hours=1)
    corrected = kyc.upload_document(borrower, kind="id_front", data=image_bytes("PNG"))
    assert (corrected.status, corrected.rejection_reason) == ("in_progress", None)

    clock.current += timedelta(hours=1)
    again = kyc.submit(borrower)
    assert (again.status, again.submitted_at, again.decided_at) == (
        "pending",
        clock.now().isoformat(),
        None,
    )
    decide(kyc, borrower, key="decide-0002")
    assert kyc.view(borrower).status == "verified"


def test_borrower_endpoints_need_a_borrower_account(
    kyc: IdentityVerificationService,
) -> None:
    with pytest.raises(AccountRequired):
        kyc.view(OFFICER)
    with pytest.raises(AccountRequired):
        kyc.view(Actor("dev-borrower", frozenset({Role.BORROWER})))  # no account behind it


# --- Staff review --------------------------------------------------------------------------


def test_review_shows_full_details_and_the_note(
    kyc: IdentityVerificationService, borrower: Actor, clock: FixedClock
) -> None:
    submitted(kyc, borrower)
    pending = kyc.get_review(AUDITOR, borrower.id)
    assert (pending.status, pending.nin, pending.card_number, pending.full_name) == (
        "pending",
        "CF90012345678A",
        "012345678",
        "Amina Nakato",
    )
    assert (pending.email, pending.mobile_money_number) == ("amina@example.com", "256772123456")

    decided = decide(kyc, borrower)
    assert decided == kyc.get_review(MANAGER, borrower.id)
    assert (pending.decided_by, kyc.get_review(OFFICER, borrower.id).decided_by) == (
        None,
        "officer-1",
    )
    assert kyc.get_review(OFFICER, borrower.id).note == "Officer note, internal"


def test_document_reads_are_audited(
    kyc: IdentityVerificationService,
    borrower: Actor,
    identity_uow: Callable[[], UnitOfWork],
) -> None:
    submitted(kyc, borrower)

    kyc.read_document(OFFICER, borrower.id, "id_front")
    kyc.read_document(MANAGER, borrower.id, "id_back")

    with identity_uow() as uow:
        views = [
            (e.actor_id, e.detail["kind"])
            for e in uow.audit.for_account(UUID(borrower.id))
            if e.action == "identity.document_viewed"
        ]
    assert views == [("officer-1", "id_front"), ("manager-1", "id_back")]
    assert audit_actions(identity_uow, borrower)[:4] == [
        "identity.details_saved",
        "identity.document_uploaded",
        "identity.document_uploaded",
        "identity.submitted",
    ]


def test_failed_document_read_is_not_audited(
    kyc: IdentityVerificationService, borrower: Actor, identity_uow: Callable[[], UnitOfWork]
) -> None:
    submitted(kyc, borrower)
    with pytest.raises(NotFound):
        kyc.read_document(OFFICER, borrower.id, "selfie")
    with pytest.raises(NotFound):
        kyc.read_document(OFFICER, str(uuid4()), "id_front")
    assert "identity.document_viewed" not in audit_actions(identity_uow, borrower)


def test_undecryptable_document_is_reported(
    identity_uow: Callable[[], UnitOfWork], clock: FixedClock, borrower: Actor
) -> None:
    from lending.identity.infrastructure.documents import EncryptedDocumentStore, generate_key

    raw = InMemoryDocumentStore()
    make_verification_service(
        identity_uow, clock, EncryptedDocumentStore(raw, generate_key())
    ).upload_document(borrower, kind="id_front", data=PHOTO)
    rotated = make_verification_service(
        identity_uow, clock, EncryptedDocumentStore(raw, generate_key())
    )
    with pytest.raises(DocumentUnreadable):
        rotated.read_document(OFFICER, borrower.id, "id_front")


def test_decision_is_idempotent(kyc: IdentityVerificationService, borrower: Actor) -> None:
    submitted(kyc, borrower)
    first = decide(kyc, borrower)
    assert decide(kyc, borrower) == first  # replay: same answer, no state conflict
    with pytest.raises(IdempotencyConflict):
        decide(kyc, borrower, "reject", "ID_UNREADABLE")
    with pytest.raises(StateConflict):
        decide(kyc, borrower, key="decide-0002")  # a new key: already verified


def test_only_pending_identities_can_be_decided(
    kyc: IdentityVerificationService, borrower: Actor
) -> None:
    with pytest.raises(StateConflict):
        decide(kyc, borrower)
    fill(kyc, borrower)
    with pytest.raises(StateConflict):
        decide(kyc, borrower, key="decide-0002")


@pytest.mark.parametrize(
    ("outcome", "code"),
    [("verify", "ID_UNREADABLE"), ("reject", "ID_OK"), ("reject", "R01"), ("maybe", "ID_OK")],
)
def test_reason_code_must_fit_the_outcome(
    kyc: IdentityVerificationService, borrower: Actor, outcome: str, code: str
) -> None:
    submitted(kyc, borrower)
    with pytest.raises(InvalidIdentity):
        decide(kyc, borrower, outcome, code)
    assert kyc.view(borrower).status == "pending"


def test_staff_cannot_review_their_own_identity(
    kyc: IdentityVerificationService, borrower: Actor
) -> None:
    submitted(kyc, borrower)
    both = Actor(borrower.id, frozenset({Role.BORROWER, Role.LOAN_OFFICER}))
    with pytest.raises(PermissionDenied):
        decide(kyc, borrower, actor=both)


@pytest.mark.parametrize(
    "actor",
    [
        Actor("b", frozenset({Role.BORROWER})),
        Actor("p", frozenset({Role.PRODUCT_MANAGER})),
        Actor("o", frozenset({Role.OPERATIONS})),
        Actor("a", frozenset({Role.ADMIN})),
    ],
    ids=lambda a: next(iter(a.roles)).value,
)
def test_only_review_staff_reach_the_staff_operations(
    kyc: IdentityVerificationService, borrower: Actor, actor: Actor
) -> None:
    submitted(kyc, borrower)
    with pytest.raises(PermissionDenied):
        kyc.list_reviews(actor, statuses=(), cursor=None, limit=20)
    with pytest.raises(PermissionDenied):
        kyc.get_review(actor, borrower.id)
    with pytest.raises(PermissionDenied):
        kyc.read_document(actor, borrower.id, "id_front")
    with pytest.raises(PermissionDenied):
        decide(kyc, borrower, actor=actor)


def test_auditors_read_reviews_but_not_images_or_decide(
    kyc: IdentityVerificationService, borrower: Actor
) -> None:
    submitted(kyc, borrower)
    assert kyc.list_reviews(AUDITOR, statuses=(), cursor=None, limit=20).items
    with pytest.raises(PermissionDenied):
        kyc.read_document(AUDITOR, borrower.id, "id_front")
    with pytest.raises(PermissionDenied):
        decide(kyc, borrower, actor=AUDITOR)


def test_queue_is_oldest_first_and_pages(
    kyc: IdentityVerificationService, identity_uow: Callable[[], UnitOfWork], clock: FixedClock
) -> None:
    borrowers = []
    for n in range(3):
        person = new_borrower(identity_uow, clock, f"b{n}@example.com")
        submitted(kyc, person, unique_details(n))
        borrowers.append(person.id)
        clock.current += timedelta(minutes=5)
    new_borrower(identity_uow, clock, "idle@example.com")  # never submitted: not listed

    first = kyc.list_reviews(OFFICER, statuses=("pending",), cursor=None, limit=2)
    assert [i.account_id for i in first.items] == borrowers[:2]
    assert first.next_cursor is not None
    second = kyc.list_reviews(OFFICER, statuses=("pending",), cursor=first.next_cursor, limit=2)
    assert ([i.account_id for i in second.items], second.next_cursor) == ([borrowers[2]], None)

    decide(kyc, Actor(borrowers[0], frozenset({Role.BORROWER})))
    pending = kyc.list_reviews(OFFICER, statuses=("pending",), cursor=None, limit=20)
    assert [i.account_id for i in pending.items] == borrowers[1:]
    everything = kyc.list_reviews(OFFICER, statuses=(), cursor=None, limit=20)
    assert [i.account_id for i in everything.items] == borrowers


def test_queue_rejects_bad_filters_and_cursors(kyc: IdentityVerificationService) -> None:
    with pytest.raises(InvalidRequest):
        kyc.list_reviews(OFFICER, statuses=("approved",), cursor=None, limit=20)
    with pytest.raises(InvalidRequest):
        kyc.list_reviews(OFFICER, statuses=(), cursor="not-a-cursor", limit=20)
    with pytest.raises(InvalidRequest):
        kyc.list_reviews(OFFICER, statuses=(), cursor=None, limit=0)


def test_unknown_account_is_not_found(kyc: IdentityVerificationService) -> None:
    for account_id in (str(uuid4()), "not-a-uuid"):
        with pytest.raises(NotFound):
            kyc.get_review(OFFICER, account_id)


# --- Verifier port, Me and the origination contract -----------------------------------------


class AutoVerifier:
    """Stands in for a provider adapter that decides on submission."""

    def __init__(self) -> None:
        self.seen: list[SubmittedIdentity] = []

    def assess(self, identity: SubmittedIdentity) -> Assessment | None:
        self.seen.append(identity)
        return Assessment(ReviewOutcome.VERIFY, "ID_OK", "exact match", "test-provider")


def test_a_verifier_adapter_can_decide_on_submission(
    identity_uow: Callable[[], UnitOfWork], clock: FixedClock, borrower: Actor
) -> None:
    verifier = AutoVerifier()
    kyc = IdentityVerificationService(
        uow_factory=identity_uow,
        clock=clock,
        documents=encrypted_memory_store()[0],
        images=PillowImageSanitizer(),
        verifier=verifier,
        reason_codes=review_codes(),
        settings=KycSettings(),
    )
    fill(kyc, borrower)

    assert kyc.submit(borrower).status == "verified"
    assert [(s.nin, s.full_name) for s in verifier.seen] == [("CF90012345678A", "Amina Nakato")]
    assert kyc.get_review(OFFICER, borrower.id).decided_by == "verifier:test-provider"


def test_me_reports_the_identity_status(
    identity: IdentityService,
    kyc: IdentityVerificationService,
    borrower: Actor,
) -> None:
    assert identity.me(borrower).identity_status == "not_started"
    submitted(kyc, borrower)
    assert identity.me(borrower).identity_status == "pending"
    decide(kyc, borrower)
    assert identity.me(borrower).identity_status == "verified"
    assert identity.me(OFFICER).identity_status == "not_started"


def test_borrower_identity_contract(kyc: IdentityVerificationService, borrower: Actor) -> None:
    assert kyc.borrower_identity("not-a-uuid") is None
    assert kyc.borrower_identity(str(uuid4())) is None
    before = kyc.borrower_identity(borrower.id)
    assert before is not None
    assert (before.status, before.nin, before.mobile_money_number) == (
        "not_started",
        None,
        "256772123456",
    )
    submitted(kyc, borrower)
    after = kyc.borrower_identity(borrower.id)
    assert after is not None
    assert (after.status, after.nin, after.date_of_birth) == (
        "pending",
        "CF90012345678A",
        "1990-05-17",
    )
