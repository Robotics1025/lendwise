"""Identity verification (KYC) of a borrower account: ID details, ID photos, review (ADR 0006).

Status flow (docs/api/mvp-contract.md "Identity verification"):
`not_started` -> `in_progress` (details or a document saved) -> `pending` (submitted)
-> `verified` | `rejected` (-> `in_progress` on any change).

Details and documents may change only while the status is `not_started`, `in_progress` or
`rejected`; a `pending` or `verified` identity is locked. Images never live here, only the
reference to the encrypted blob the document store holds.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, datetime
from enum import StrEnum
from uuid import UUID

from lending.shared.domain.model import DomainError, StateConflict, require_utc
from lending.shared.domain.national_id import CARD_NUMBER, NIN, NIN_RULE

ISO_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
MIN_AGE, MAX_AGE = 18, 75
NOTE_MAX_LENGTH = 1000

MAX_DOCUMENT_BYTES = 5 * 1024 * 1024
MIN_SHORT_SIDE_PX = 600

# Magic numbers of the formats a borrower may upload. Declared content types and file names are
# never trusted.
_JPEG = b"\xff\xd8\xff"
_PNG = b"\x89PNG\r\n\x1a\n"
_PDF = b"%PDF-"


class InvalidIdentity(DomainError):
    pass


class IdentityLocked(StateConflict):
    """Details or documents changed while the identity is pending review or verified."""


class IdentityIncomplete(DomainError):
    def __init__(self, missing: tuple[str, ...]) -> None:
        super().__init__(f"identity is incomplete: missing {', '.join(missing)}")
        self.missing = missing


class IdentityStatus(StrEnum):
    NOT_STARTED = "not_started"
    IN_PROGRESS = "in_progress"
    PENDING = "pending"
    VERIFIED = "verified"
    REJECTED = "rejected"


EDITABLE = frozenset(
    {IdentityStatus.NOT_STARTED, IdentityStatus.IN_PROGRESS, IdentityStatus.REJECTED}
)
# Statuses with which a borrower may apply for a loan (ADR 0006 decision 4).
SUBMITTED = frozenset({IdentityStatus.PENDING, IdentityStatus.VERIFIED})
# Statuses that have been through submission at least once (the staff queue's default).
REVIEWABLE = frozenset({IdentityStatus.PENDING, IdentityStatus.VERIFIED, IdentityStatus.REJECTED})


class DocumentKind(StrEnum):
    ID_FRONT = "id_front"
    ID_BACK = "id_back"
    SELFIE = "selfie"
    PROFILE_PHOTO = "profile_photo"  # optional
    INCOME_PROOF = "income_proof"  # optional; an image or a PDF (payslip, bank statement)


class ContentType(StrEnum):
    """What a stored document is: images are always re-encoded to JPEG; PDFs are kept as sent."""

    JPEG = "image/jpeg"
    PDF = "application/pdf"


# Kinds that may be uploaded as a PDF instead of an image.
PDF_KINDS = frozenset({DocumentKind.INCOME_PROOF})


class ReviewOutcome(StrEnum):
    VERIFY = "verify"
    REJECT = "reject"


class ImageType(StrEnum):
    JPEG = "jpeg"
    PNG = "png"
    WEBP = "webp"


def detect_image_type(data: bytes) -> ImageType | None:
    """The image format by its leading bytes, or None for anything else."""
    if data.startswith(_JPEG):
        return ImageType.JPEG
    if data.startswith(_PNG):
        return ImageType.PNG
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ImageType.WEBP
    return None


def is_pdf(data: bytes) -> bool:
    """A PDF by its leading bytes (`%PDF-`)."""
    return data.startswith(_PDF)


def age_on(date_of_birth: date, day: date) -> int:
    before_birthday = (day.month, day.day) < (date_of_birth.month, date_of_birth.day)
    return day.year - date_of_birth.year - before_birthday


def parse_date(raw: object) -> date:
    try:
        if not isinstance(raw, str) or not ISO_DATE.fullmatch(raw):
            raise ValueError
        return date.fromisoformat(raw)
    except ValueError:
        raise InvalidIdentity(
            "date_of_birth must be a valid YYYY-MM-DD date", field="date_of_birth"
        ) from None


def mask(value: str, *, keep: int) -> str:
    return "*" * (len(value) - keep) + value[-keep:]


@dataclass(frozen=True, slots=True)
class IdentityDetails:
    """What is printed on the National ID card, validated and normalised to upper case."""

    nin: str
    card_number: str
    date_of_birth: date

    def __post_init__(self) -> None:
        nin = self.nin.strip().upper() if isinstance(self.nin, str) else ""
        if not NIN.fullmatch(nin):
            raise InvalidIdentity(f"nin {NIN_RULE}", field="nin")
        object.__setattr__(self, "nin", nin)
        card = self.card_number.strip() if isinstance(self.card_number, str) else ""
        if not CARD_NUMBER.fullmatch(card):
            raise InvalidIdentity("card_number must be 9 digits", field="card_number")
        object.__setattr__(self, "card_number", card)
        if not isinstance(self.date_of_birth, date) or isinstance(self.date_of_birth, datetime):
            raise InvalidIdentity("date_of_birth must be a date")

    @classmethod
    def parse(cls, *, nin: object, card_number: object, date_of_birth: object) -> IdentityDetails:
        return cls(
            nin=nin if isinstance(nin, str) else "",
            card_number=card_number if isinstance(card_number, str) else "",
            date_of_birth=parse_date(date_of_birth),
        )

    def check_age(self, today: date) -> None:
        """`today` is the calendar date in Africa/Kampala, supplied by the application."""
        if not MIN_AGE <= age_on(self.date_of_birth, today) <= MAX_AGE:
            raise InvalidIdentity(
                f"date_of_birth must give an age of {MIN_AGE} to {MAX_AGE}", field="date_of_birth"
            )

    @property
    def nin_masked(self) -> str:
        return mask(self.nin, keep=4)

    @property
    def card_number_masked(self) -> str:
        return mask(self.card_number, keep=3)


@dataclass(frozen=True, slots=True)
class IdentityDocument:
    """Metadata of one stored document. `storage_key` names the encrypted blob.

    Images are re-encoded JPEGs with their pixel dimensions; a PDF (only for `PDF_KINDS`) has
    no dimensions.
    """

    kind: DocumentKind
    storage_key: str
    uploaded_at: datetime
    size_bytes: int
    width: int | None
    height: int | None
    sha256: str  # of the stored, unencrypted bytes (the re-encoded JPEG, or the PDF as sent)
    content_type: ContentType = ContentType.JPEG

    def __post_init__(self) -> None:
        object.__setattr__(self, "kind", DocumentKind(self.kind))
        object.__setattr__(self, "content_type", ContentType(self.content_type))
        object.__setattr__(self, "uploaded_at", require_utc(self.uploaded_at, "uploaded_at"))
        if not self.storage_key:
            raise InvalidIdentity("storage_key is required")
        if self.size_bytes <= 0:
            raise InvalidIdentity("document size must be positive")
        if self.content_type is ContentType.PDF:
            if self.kind not in PDF_KINDS:
                raise InvalidIdentity(f"{self.kind.value} must be an image, not a PDF")
            if self.width is not None or self.height is not None:
                raise InvalidIdentity("a PDF document has no pixel dimensions")
        elif self.width is None or self.height is None or self.width <= 0 or self.height <= 0:
            raise InvalidIdentity("image dimensions must be positive")


@dataclass(frozen=True, slots=True)
class Review:
    """The decision on the latest submission, by a person or by a verifier adapter."""

    outcome: ReviewOutcome
    reason_code: str
    note: str
    decided_by: str
    decided_at: datetime

    def __post_init__(self) -> None:
        object.__setattr__(self, "outcome", ReviewOutcome(self.outcome))
        object.__setattr__(self, "decided_at", require_utc(self.decided_at, "decided_at"))
        if not self.reason_code or not self.decided_by:
            raise InvalidIdentity("a review needs a reason code and a reviewer")
        if len(self.note) > NOTE_MAX_LENGTH:
            raise InvalidIdentity(f"note must be at most {NOTE_MAX_LENGTH} characters")


@dataclass(slots=True)
class IdentityVerification:
    """The identity verification of one account (aggregate root, keyed by the account id).

    `submitted_at` and `review` describe the latest submission; a rejected identity keeps them
    while the borrower corrects it, so the rejection reason stays visible until resubmission.
    """

    account_id: UUID
    status: IdentityStatus = IdentityStatus.NOT_STARTED
    details: IdentityDetails | None = None
    documents: dict[DocumentKind, IdentityDocument] = field(default_factory=dict)
    submitted_at: datetime | None = None
    review: Review | None = None
    version: int = 0

    @property
    def editable(self) -> bool:
        return self.status in EDITABLE

    def _change(self) -> None:
        if not self.editable:
            raise IdentityLocked(f"identity is {self.status.value}; it cannot be changed now")
        self.status = IdentityStatus.IN_PROGRESS

    def save_details(self, details: IdentityDetails) -> None:
        self._change()
        self.details = details

    def attach(self, document: IdentityDocument) -> IdentityDocument | None:
        """Store a document, replacing the earlier one of the same kind (which is returned)."""
        self._change()
        previous = self.documents.get(document.kind)
        self.documents[document.kind] = document
        return previous

    def missing(self, *, require_selfie: bool) -> tuple[str, ...]:
        needed: list[str] = []
        if self.details is None:
            needed.append("details")
        kinds = [DocumentKind.ID_FRONT, DocumentKind.ID_BACK]
        if require_selfie:
            kinds.append(DocumentKind.SELFIE)
        needed.extend(kind.value for kind in kinds if kind not in self.documents)
        return tuple(needed)

    def submit(
        self, *, at: datetime, require_selfie: bool, also_missing: tuple[str, ...] = ()
    ) -> bool:
        """Send for review. Returns False when it was already pending (nothing changes)."""
        if self.status is IdentityStatus.PENDING:
            return False
        if not self.editable:
            raise IdentityLocked(f"identity is {self.status.value}; it cannot be submitted")
        missing = (*self.missing(require_selfie=require_selfie), *also_missing)
        if missing:
            raise IdentityIncomplete(missing)
        self.status = IdentityStatus.PENDING
        self.submitted_at = require_utc(at, "at")
        self.review = None
        return True

    def decide(self, review: Review) -> None:
        if self.status is not IdentityStatus.PENDING:
            raise StateConflict(f"identity is {self.status.value}; only pending can be decided")
        self.review = review
        self.status = (
            IdentityStatus.VERIFIED
            if review.outcome is ReviewOutcome.VERIFY
            else IdentityStatus.REJECTED
        )
