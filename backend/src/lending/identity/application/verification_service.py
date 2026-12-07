"""Borrower identity verification and staff review (ADR 0006).

Contract: docs/api/mvp-contract.md "Identity verification". Images are re-encoded (metadata
stripped) by an `ImageSanitizer`, stored through a `DocumentStore` that encrypts at rest, and
read back only by deciding staff, each read written to the audit log before the bytes leave.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import logging
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID, uuid4

from lending.identity.application.errors import (
    NIN_IN_USE_DETAIL,
    AccountRequired,
    DocumentUnreadable,
    DuplicateDocument,
    FileTooLarge,
    IdentityIncompleteError,
    IdentityLockedError,
    ImageTooSmall,
    NinGenderMismatch,
    NinInUse,
    UnsupportedImage,
)
from lending.identity.application.ports import (
    AuditEntry,
    CustomerPosition,
    DocumentStore,
    IdentityVerifier,
    ImageSanitizer,
    ReviewPosition,
    SubmittedIdentity,
    UnitOfWork,
)
from lending.identity.application.settings import KycSettings
from lending.identity.application.verification_views import (
    BorrowerContactFacts,
    BorrowerIdentityFacts,
    IdentityReviewPage,
    IdentityReviewView,
    IdentityView,
)
from lending.identity.domain.account import Account
from lending.identity.domain.events import IdentityRejected, IdentitySubmitted, IdentityVerified
from lending.identity.domain.review_codes import ReviewCode, ReviewCodeCatalog
from lending.identity.domain.verification import (
    MAX_DOCUMENT_BYTES,
    MIN_SHORT_SIDE_PX,
    PDF_KINDS,
    ContentType,
    DocumentKind,
    IdentityDetails,
    IdentityDocument,
    IdentityIncomplete,
    IdentityLocked,
    IdentityStatus,
    IdentityVerification,
    InvalidIdentity,
    Review,
    ReviewOutcome,
    detect_image_type,
    is_pdf,
)
from lending.shared.application.errors import (
    Conflict,
    IdempotencyConflict,
    InvalidRequest,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.ports import Clock, IdempotencyRecord, fingerprint
from lending.shared.application.security import Actor, Role
from lending.shared.domain.national_id import NIN_GENDER_MISMATCH, nin_matches_gender

logger = logging.getLogger(__name__)

REVIEWER_ROLES = (Role.ADMIN, Role.AUDITOR)
DECIDER_ROLES = (Role.ADMIN,)
MAX_LIMIT = 100
UNIQUE_IMAGE_KINDS = frozenset({DocumentKind.ID_FRONT, DocumentKind.ID_BACK, DocumentKind.SELFIE})


@dataclass(frozen=True, slots=True)
class DocumentContent:
    """A decrypted stored document and its media type (`image/jpeg` or `application/pdf`)."""

    data: bytes
    content_type: str


def require_any_role(actor: Actor, roles: tuple[Role, ...]) -> None:
    if not any(actor.has(role) for role in roles):
        raise PermissionDenied(f"requires one of the roles {[r.value for r in roles]}")


@dataclass(frozen=True, slots=True)
class DecideIdentity:
    idempotency_key: str
    account_id: str
    outcome: str
    reason_code: str
    note: str = ""  # internal to staff; never shown to the borrower

    def fingerprint(self) -> str:
        return fingerprint(
            {
                "account_id": self.account_id,
                "outcome": self.outcome,
                "reason_code": self.reason_code,
                "note": self.note,
            }
        )


def decision_event(
    account_id: UUID, outcome: ReviewOutcome, code: ReviewCode, decided_by: str, at: datetime
) -> IdentityVerified | IdentityRejected:
    """The published fact of a review decision: never the reviewer's note (ADR 0012)."""
    if outcome is ReviewOutcome.VERIFY:
        return IdentityVerified(
            occurred_at=at, account_id=str(account_id), reason_code=code.code, decided_by=decided_by
        )
    return IdentityRejected(
        occurred_at=at,
        account_id=str(account_id),
        reason_code=code.code,
        reason_text=code.borrower_text,
        decided_by=decided_by,
    )


def encode_cursor(position: ReviewPosition) -> str:
    raw = f"{position.submitted_at.isoformat()}|{position.account_id}"
    return base64.urlsafe_b64encode(raw.encode()).decode()


def decode_cursor(cursor: str) -> ReviewPosition:
    try:
        raw = base64.urlsafe_b64decode(cursor.encode("ascii")).decode()
        at, account_id = raw.split("|")
        submitted_at = datetime.fromisoformat(at)
        if submitted_at.utcoffset() is None:
            raise ValueError("naive timestamp")
        return ReviewPosition(submitted_at, UUID(account_id))
    except (ValueError, UnicodeError, binascii.Error):
        raise InvalidRequest("invalid pagination cursor") from None


def _account_id(raw: str) -> UUID | None:
    try:
        return UUID(raw)
    except ValueError:
        return None


_LAST_ID = UUID(int=(1 << 128) - 1)
_SIGNUP_PAGE = 200
_UNSUBMITTED = frozenset({IdentityStatus.NOT_STARTED, IdentityStatus.IN_PROGRESS})


@dataclass(frozen=True, slots=True)
class UnfinishedSignupFacts:
    account_id: str
    signed_up_at: datetime
    name: str = ""  # the name they gave, or "" before they reached that step


class IdentityVerificationService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        clock: Clock,
        documents: DocumentStore,
        images: ImageSanitizer,
        verifier: IdentityVerifier,
        reason_codes: ReviewCodeCatalog,
        settings: KycSettings,
        new_id: Callable[[], UUID] = uuid4,
    ) -> None:
        self._uow_factory = uow_factory
        self._clock = clock
        self._documents = documents
        self._images = images
        self._verifier = verifier
        self._reason_codes = reason_codes
        self._settings = settings
        self._new_id = new_id

    # --- Borrower --------------------------------------------------------------------------

    def view(self, actor: Actor) -> IdentityView:
        with self._uow_factory() as uow:
            account = self._borrower_account(uow, actor)
            return self._view(uow.verifications.get(account.id))

    def save_details(
        self, actor: Actor, *, nin: str, card_number: str, date_of_birth: str
    ) -> IdentityView:
        details = IdentityDetails.parse(
            nin=nin, card_number=card_number, date_of_birth=date_of_birth
        )
        now = self._clock.now()
        details.check_age(now.astimezone(self._settings.timezone).date())
        gender = None
        with self._uow_factory() as uow:
            account = self._borrower_account(uow, actor)
            profile = None if account.onboarding is None else account.onboarding.profile
            gender = None if profile is None else profile.gender
        if gender is not None and not nin_matches_gender(details.nin, gender.value):
            raise NinGenderMismatch(NIN_GENDER_MISMATCH, field="nin")
        self._refuse_nin_in_use(actor, account.id, details)
        with self._uow_factory() as uow:
            account = self._borrower_account(uow, actor)
            verification, is_new = self._load_or_start(uow, account.id)
            self._edit(lambda: verification.save_details(details))
            self._store(uow, verification, is_new)
            uow.audit.append(AuditEntry(now, actor.id, "identity.details_saved", account.id))
            uow.commit()
        return self._view(verification)

    def upload_document(self, actor: Actor, *, kind: str, data: bytes) -> IdentityView:
        try:
            document_kind = DocumentKind(kind)
        except ValueError:
            raise InvalidIdentity(
                f"kind must be one of {[k.value for k in DocumentKind]}"
            ) from None
        if len(data) > MAX_DOCUMENT_BYTES:
            raise FileTooLarge(f"files may be at most {MAX_DOCUMENT_BYTES} bytes")
        pdf_allowed = document_kind in PDF_KINDS
        pdf = is_pdf(data)
        image_type = None if pdf else detect_image_type(data)
        if pdf and not pdf_allowed:
            raise UnsupportedImage(f"{document_kind.value} must be a JPEG, PNG or WebP image")
        if not pdf and image_type is None:
            raise UnsupportedImage(
                "upload a JPEG, PNG or WebP image" + (" or a PDF" if pdf_allowed else "")
            )
        with self._uow_factory() as uow:
            # Fail fast before the expensive decode when the identity is locked.
            account = self._borrower_account(uow, actor)
            current = uow.verifications.get(account.id)
            if current is not None and not current.editable:
                raise IdentityLockedError(f"identity is {current.status.value}; it is locked")
        stored: bytes
        width: int | None
        height: int | None
        if image_type is None:
            # A PDF is stored as sent (encrypted at rest); only staff with a decider role read it.
            stored, width, height, content_type = data, None, None, ContentType.PDF
        else:
            image = self._images.sanitize(data, image_type)
            if min(image.width, image.height) < MIN_SHORT_SIDE_PX:
                raise ImageTooSmall(
                    f"the short side of the image must be at least {MIN_SHORT_SIDE_PX} px"
                )
            stored, width, height = image.jpeg, image.width, image.height
            content_type = ContentType.JPEG

        now = self._clock.now()
        key = f"{account.id}/{self._new_id()}"
        document = IdentityDocument(
            kind=document_kind,
            storage_key=key,
            uploaded_at=now,
            size_bytes=len(stored),
            width=width,
            height=height,
            sha256=hashlib.sha256(stored).hexdigest(),
            content_type=content_type,
        )
        self._documents.put(key, stored)
        try:
            with self._uow_factory() as uow:
                verification, is_new = self._load_or_start(uow, account.id)
                self._refuse_duplicate(verification, document_kind, document.sha256)
                previous = self._edit(lambda: verification.attach(document))
                self._store(uow, verification, is_new)
                uow.audit.append(
                    AuditEntry(
                        now,
                        actor.id,
                        "identity.document_uploaded",
                        account.id,
                        {"kind": document_kind.value, "sha256": document.sha256},
                    )
                )
                uow.commit()
        except BaseException:
            self._discard(key)
            raise
        if previous is not None:
            self._discard(previous.storage_key)
        return self._view(verification)

    def submit(self, actor: Actor) -> IdentityView:
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = self._borrower_account(uow, actor)
            current = uow.verifications.get(account.id)
        if current is not None and current.details is not None and current.editable:
            self._refuse_nin_in_use(actor, account.id, current.details)
        with self._uow_factory() as uow:
            account = self._borrower_account(uow, actor)
            verification = uow.verifications.get(account.id) or IdentityVerification(account.id)
            also_missing = () if account.onboarding_completed else ("onboarding",)
            try:
                changed = verification.submit(
                    at=now, require_selfie=self._settings.require_selfie, also_missing=also_missing
                )
            except IdentityIncomplete as error:
                raise IdentityIncompleteError(error.missing) from None
            except IdentityLocked as error:
                raise IdentityLockedError(str(error)) from None
            if not changed:
                # Submitting again while pending re-checks only allowlisted test numbers
                # (KYC_TEST_AUTO_APPROVE); nobody else's check is resent or charged twice.
                listed = getattr(self._verifier, "lists", None)
                if (
                    verification.status is IdentityStatus.PENDING
                    and callable(listed)
                    and listed(account.login_phone)
                ):
                    return self._assess(account, verification)
                return self._view(verification)
            uow.verifications.update(verification)
            uow.audit.append(AuditEntry(now, actor.id, "identity.submitted", account.id))
            uow.outbox.append([IdentitySubmitted(occurred_at=now, account_id=str(account.id))])
            uow.commit()
        return self._assess(account, verification)

    # --- Staff -----------------------------------------------------------------------------

    def list_reviews(
        self, actor: Actor, *, statuses: Sequence[str], cursor: str | None, limit: int
    ) -> IdentityReviewPage:
        """Submitted identities, oldest submission first. No status filter: every submission."""
        require_any_role(actor, REVIEWER_ROLES)
        if isinstance(limit, bool) or not 1 <= limit <= MAX_LIMIT:
            raise InvalidRequest(f"limit must be between 1 and {MAX_LIMIT}")
        try:
            wanted = [IdentityStatus(s) for s in statuses]
        except ValueError:
            known = [s.value for s in IdentityStatus]
            raise InvalidRequest(f"unknown status filter; expected some of {known}") from None
        if not wanted:
            wanted = [IdentityStatus.PENDING, IdentityStatus.VERIFIED, IdentityStatus.REJECTED]
        after = None if cursor is None else decode_cursor(cursor)
        with self._uow_factory() as uow:
            rows = uow.verifications.list_submitted(wanted, after, limit + 1)
            page = rows[:limit]
            items = tuple(IdentityReviewView.of(self._account(uow, v.account_id), v) for v in page)
        next_cursor = None
        if len(rows) > limit and page[-1].submitted_at is not None:
            next_cursor = encode_cursor(ReviewPosition(page[-1].submitted_at, page[-1].account_id))
        return IdentityReviewPage(items=items, next_cursor=next_cursor)

    def get_review(self, actor: Actor, account_id: str) -> IdentityReviewView:
        require_any_role(actor, REVIEWER_ROLES)
        key = self._known_account_id(account_id)
        with self._uow_factory() as uow:
            account = self._account(uow, key)
            return IdentityReviewView.of(account, uow.verifications.get(key))

    def read_document(self, actor: Actor, account_id: str, kind: str) -> DocumentContent:
        """The decrypted document. The read is committed to the audit log before it is returned."""
        require_any_role(actor, DECIDER_ROLES)
        key = self._known_account_id(account_id)
        try:
            document_kind = DocumentKind(kind)
        except ValueError:
            raise NotFound(f"no {kind} document") from None
        with self._uow_factory() as uow:
            verification = uow.verifications.get(key)
            document = None if verification is None else verification.documents.get(document_kind)
            if document is None:
                raise NotFound(f"no {document_kind.value} document for account {account_id}")
            data = self._documents.get(document.storage_key)
            if data is None:
                raise NotFound(f"the {document_kind.value} image is no longer stored")
            if hashlib.sha256(data).hexdigest() != document.sha256:
                raise DocumentUnreadable("the stored image failed its integrity check")
            uow.audit.append(
                AuditEntry(
                    self._clock.now(),
                    actor.id,
                    "identity.document_viewed",
                    key,
                    {"kind": document_kind.value},
                )
            )
            uow.commit()
        return DocumentContent(data=data, content_type=document.content_type.value)

    def decide(self, actor: Actor, command: DecideIdentity) -> IdentityReviewView:
        """Record a manual review decision. Only a pending identity can be decided."""
        require_any_role(actor, DECIDER_ROLES)
        key = self._known_account_id(command.account_id)
        if actor.id == str(key):
            raise PermissionDenied("you cannot review your own identity")
        scope, idem_key, print_ = (
            f"identity.decide:{actor.id}",
            command.idempotency_key,
            command.fingerprint(),
        )

        def attempt() -> IdentityReviewView:
            with self._uow_factory() as uow:
                replay = self._replay(uow, scope, idem_key, print_)
                if replay is not None:
                    return replay
                try:
                    outcome = ReviewOutcome(command.outcome)
                except ValueError:
                    raise InvalidIdentity(f"unknown outcome {command.outcome!r}") from None
                code = self._reason_codes.check(outcome, command.reason_code)
                account = self._account(uow, key)
                verification = uow.verifications.get(key) or IdentityVerification(key)
                now = self._clock.now()
                verification.decide(Review(outcome, code.code, command.note, actor.id, now))
                uow.verifications.update(verification)
                uow.outbox.append([decision_event(key, outcome, code, actor.id, now)])
                uow.audit.append(
                    AuditEntry(
                        now,
                        actor.id,
                        f"identity.{verification.status.value}",
                        key,
                        {"reason_code": code.code},
                    )
                )
                view = IdentityReviewView.of(account, verification)
                uow.idempotency.put(
                    scope, idem_key, IdempotencyRecord(print_, str(key), view.to_json())
                )
                uow.commit()
                return view

        try:
            return attempt()
        except IdempotencyConflict:
            raise
        except Conflict:
            # A concurrent request may have claimed the same key between our check and commit.
            with self._uow_factory() as uow:
                replay = self._replay(uow, scope, idem_key, print_)
            if replay is None:
                raise
            return replay

    # --- Contract for other contexts -------------------------------------------------------

    def borrower_identity(self, account_id: str) -> BorrowerIdentityFacts | None:
        key = _account_id(account_id)
        if key is None:
            return None
        with self._uow_factory() as uow:
            account = uow.accounts.get(key)
            if account is None:
                return None
            verification = uow.verifications.get(key)
        details = None if verification is None else verification.details
        status = IdentityStatus.NOT_STARTED if verification is None else verification.status
        return BorrowerIdentityFacts(
            account_id=str(key),
            status=status.value,
            nin=None if details is None else details.nin,
            date_of_birth=None if details is None else details.date_of_birth.isoformat(),
            mobile_money_number=account.mobile_money_number,
            sign_in_phone=account.login_phone,
            payout_number=account.payout_number,
        )

    def borrower_contact(self, account_id: str) -> BorrowerContactFacts | None:
        """How to reach a borrower account; None for unknown ids and non-borrowers."""
        key = _account_id(account_id)
        if key is None:
            return None
        with self._uow_factory() as uow:
            account = uow.accounts.get(key)
        if account is None or Role.BORROWER.value not in account.roles:
            return None
        # Only an email the borrower proved; never the questionnaire's unverified one (ADR 0022).
        email = account.email if account.email_verified else None
        return BorrowerContactFacts(
            account_id=str(key),
            phone=account.login_phone or account.mobile_money_number,
            email=email,
            marketing_opt_in=account.marketing_opt_in,
        )

    def unfinished_signups(self, start: datetime, end: datetime) -> list[UnfinishedSignupFacts]:
        """Borrowers who signed up in `[start, end)` and have never submitted their identity.

        Read by the notifications context to remind them to finish (ADR 0012). Rejected
        identities are left out: the rejection notice already told them what to fix.
        """
        found: list[UnfinishedSignupFacts] = []
        before = CustomerPosition(end, _LAST_ID)
        with self._uow_factory() as uow:
            while True:
                page = uow.accounts.search_borrowers(None, before, _SIGNUP_PAGE)
                fresh = [a for a in page if a.created_at >= start]
                statuses = uow.verifications.statuses([a.id for a in fresh])
                found += [
                    UnfinishedSignupFacts(str(a.id), a.created_at, a.display_name or "")
                    for a in fresh
                    if statuses.get(a.id, IdentityStatus.NOT_STARTED) in _UNSUBMITTED
                ]
                if len(page) < _SIGNUP_PAGE or len(fresh) < len(page):
                    return found
                before = CustomerPosition(page[-1].created_at, page[-1].id)

    # --- Internals -------------------------------------------------------------------------

    def _view(self, verification: IdentityVerification | None) -> IdentityView:
        return IdentityView.of(
            verification,
            selfie_required=self._settings.require_selfie,
            reason_codes=self._reason_codes,
        )

    def _assess(self, account: Account, verification: IdentityVerification) -> IdentityView:
        """Offer the submission to the verifier; manual review leaves it pending."""
        details = verification.details
        if details is None:  # submit() guarantees details; keeps the type checker honest
            return self._view(verification)
        assessment = self._verifier.assess(
            SubmittedIdentity(
                account_id=account.id,
                full_name=None if account.onboarding is None else account.onboarding.full_name,
                nin=details.nin,
                card_number=details.card_number,
                date_of_birth=details.date_of_birth,
                login_phone=account.login_phone,
            )
        )
        if assessment is None:
            return self._view(verification)
        code = self._reason_codes.check(assessment.outcome, assessment.reason_code)
        reviewer = f"verifier:{assessment.verifier}"
        now = self._clock.now()
        with self._uow_factory() as uow:
            current = uow.verifications.get(account.id)
            if current is None or current.status is not IdentityStatus.PENDING:
                return self._view(current)
            current.decide(Review(assessment.outcome, code.code, assessment.note, reviewer, now))
            uow.verifications.update(current)
            uow.outbox.append([decision_event(account.id, assessment.outcome, code, reviewer, now)])
            uow.audit.append(
                AuditEntry(
                    now,
                    reviewer,
                    f"identity.{current.status.value}",
                    account.id,
                    {"reason_code": code.code},
                )
            )
            uow.commit()
        return self._view(current)

    def _refuse_nin_in_use(self, actor: Actor, account_id: UUID, details: IdentityDetails) -> None:
        """409 `nin_in_use` when another account's pending or verified identity has this NIN.

        The refusal is written to the audit log (its own transaction) so staff can follow up.
        """
        with self._uow_factory() as uow:
            other = uow.verifications.holder_of(
                details.nin, details.card_number, excluding=account_id
            )
            if other is None:
                return
            uow.audit.append(
                AuditEntry(
                    self._clock.now(),
                    actor.id,
                    "identity.nin_in_use",
                    account_id,
                    {"other_account_id": str(other)},
                )
            )
            uow.commit()
        raise NinInUse(NIN_IN_USE_DETAIL, field="nin")

    @staticmethod
    def _refuse_duplicate(
        verification: IdentityVerification | None, kind: DocumentKind, sha256: str
    ) -> None:
        """One image may not stand for two of id_front, id_back and selfie (ADR 0022)."""
        if verification is None or kind not in UNIQUE_IMAGE_KINDS:
            return
        for other_kind, other in verification.documents.items():
            if other_kind != kind and other_kind in UNIQUE_IMAGE_KINDS and other.sha256 == sha256:
                raise DuplicateDocument(
                    f"This photo is already your {other_kind.value.replace('_', ' ')}. "
                    "Take a new photo.",
                    field="file",
                )

    @staticmethod
    def _edit[T](change: Callable[[], T]) -> T:
        try:
            return change()
        except IdentityLocked as error:
            raise IdentityLockedError(str(error)) from None

    @staticmethod
    def _load_or_start(uow: UnitOfWork, account_id: UUID) -> tuple[IdentityVerification, bool]:
        verification = uow.verifications.get(account_id)
        if verification is None:
            return IdentityVerification(account_id), True
        return verification, False

    @staticmethod
    def _store(uow: UnitOfWork, verification: IdentityVerification, is_new: bool) -> None:
        if is_new:
            uow.verifications.add(verification)
        else:
            uow.verifications.update(verification)

    @staticmethod
    def _borrower_account(uow: UnitOfWork, actor: Actor) -> Account:
        if not actor.has(Role.BORROWER):
            raise AccountRequired("identity verification is for borrower accounts")
        key = _account_id(actor.id)
        account = None if key is None else uow.accounts.get(key)
        if account is None:
            raise AccountRequired("sign in with a borrower account first")
        return account

    @staticmethod
    def _known_account_id(raw: str) -> UUID:
        key = _account_id(raw)
        if key is None:
            raise NotFound(f"account {raw} not found")
        return key

    @staticmethod
    def _account(uow: UnitOfWork, account_id: UUID) -> Account:
        account = uow.accounts.get(account_id)
        if account is None:
            raise NotFound(f"account {account_id} not found")
        return account

    @staticmethod
    def _replay(uow: UnitOfWork, scope: str, key: str, print_: str) -> IdentityReviewView | None:
        record = uow.idempotency.get(scope, key)
        if record is None:
            return None
        if record.fingerprint != print_:
            raise IdempotencyConflict("idempotency key was already used for a different request")
        return IdentityReviewView.from_json(record.response)

    def _discard(self, key: str) -> None:
        try:
            self._documents.delete(key)
        except Exception:
            logger.exception("could not delete stored identity document %s", key)
