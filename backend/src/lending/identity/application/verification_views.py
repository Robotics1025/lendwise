"""Read models for identity verification (contract types `IdentityView`, `IdentityReview`)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from lending.identity.domain.account import Account
from lending.identity.domain.review_codes import ReviewCodeCatalog
from lending.identity.domain.verification import (
    DocumentKind,
    IdentityStatus,
    IdentityVerification,
)
from lending.shared.application.serialization import from_primitive, to_primitive

_DOCUMENT_ORDER = tuple(DocumentKind)


@dataclass(frozen=True, slots=True)
class DocumentRef:
    kind: str
    uploaded_at: str
    # "image/jpeg", or "application/pdf" (income_proof only). Defaulted for replays stored
    # before PDFs existed.
    content_type: str = "image/jpeg"


def _documents(verification: IdentityVerification | None) -> tuple[DocumentRef, ...]:
    if verification is None:
        return ()
    return tuple(
        DocumentRef(
            kind=kind.value,
            uploaded_at=doc.uploaded_at.isoformat(),
            content_type=doc.content_type.value,
        )
        for kind in _DOCUMENT_ORDER
        if (doc := verification.documents.get(kind)) is not None
    )


@dataclass(frozen=True, slots=True)
class IdentityView:
    """What the borrower sees: masked numbers, and only borrower-facing rejection wording."""

    status: str
    nin_masked: str | None
    card_number_masked: str | None
    date_of_birth: str | None
    documents: tuple[DocumentRef, ...]
    selfie_required: bool
    submitted_at: str | None
    decided_at: str | None
    rejection_reason: str | None

    @classmethod
    def of(
        cls,
        verification: IdentityVerification | None,
        *,
        selfie_required: bool,
        reason_codes: ReviewCodeCatalog,
    ) -> IdentityView:
        details = None if verification is None else verification.details
        review = None if verification is None else verification.review
        rejection = None
        if (
            verification is not None
            and verification.status is IdentityStatus.REJECTED
            and review is not None
        ):
            code = reason_codes.get(review.reason_code)
            rejection = None if code is None else code.borrower_text
        return cls(
            status=(
                IdentityStatus.NOT_STARTED if verification is None else verification.status
            ).value,
            nin_masked=None if details is None else details.nin_masked,
            card_number_masked=None if details is None else details.card_number_masked,
            date_of_birth=None if details is None else details.date_of_birth.isoformat(),
            documents=_documents(verification),
            selfie_required=selfie_required,
            submitted_at=(
                None
                if verification is None or verification.submitted_at is None
                else verification.submitted_at.isoformat()
            ),
            decided_at=None if review is None else review.decided_at.isoformat(),
            rejection_reason=rejection,
        )

    def to_dict(self) -> dict[str, Any]:
        return dict(to_primitive(self))


@dataclass(frozen=True, slots=True)
class IdentityReviewView:
    """What staff see: full numbers and the reviewer's note."""

    account_id: str
    status: str
    full_name: str | None
    email: str | None
    mobile_money_number: str | None
    nin: str | None
    card_number: str | None
    date_of_birth: str | None
    documents: tuple[DocumentRef, ...]
    submitted_at: str | None
    decided_at: str | None
    decided_by: str | None
    reason_code: str | None
    note: str | None

    @classmethod
    def of(cls, account: Account, verification: IdentityVerification | None) -> IdentityReviewView:
        details = None if verification is None else verification.details
        review = None if verification is None else verification.review
        submitted = None if verification is None else verification.submitted_at
        return cls(
            account_id=str(account.id),
            status=(
                IdentityStatus.NOT_STARTED if verification is None else verification.status
            ).value,
            full_name=None if account.onboarding is None else account.onboarding.full_name,
            email=account.email,
            mobile_money_number=account.mobile_money_number,
            nin=None if details is None else details.nin,
            card_number=None if details is None else details.card_number,
            date_of_birth=None if details is None else details.date_of_birth.isoformat(),
            documents=_documents(verification),
            submitted_at=None if submitted is None else submitted.isoformat(),
            decided_at=None if review is None else review.decided_at.isoformat(),
            decided_by=None if review is None else review.decided_by,
            reason_code=None if review is None else review.reason_code,
            note=None if review is None else review.note,
        )

    def to_dict(self) -> dict[str, Any]:
        return dict(to_primitive(self))

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), sort_keys=True)

    @classmethod
    def from_json(cls, raw: str) -> IdentityReviewView:
        return from_primitive(cls, json.loads(raw))


@dataclass(frozen=True, slots=True)
class IdentityReviewPage:
    items: tuple[IdentityReviewView, ...]
    next_cursor: str | None

    def to_dict(self) -> dict[str, Any]:
        return dict(to_primitive(self))


@dataclass(frozen=True, slots=True)
class BorrowerIdentityFacts:
    """Published contract for other contexts (origination): what an account's identity says.

    Origination copies `nin`, `date_of_birth` and `mobile_money_number` into an application and
    checks `status` before accepting or approving one (ADR 0006 decisions 4 and 5).
    """

    account_id: str
    status: str
    nin: str | None
    date_of_birth: str | None  # YYYY-MM-DD
    mobile_money_number: str | None
    # The number the borrower signs in with, proven by SMS.
    sign_in_phone: str | None = None
    # The proven number loans are paid out to: the sign-in phone, else a verified phone
    # (ADR 0022). None for an email account that has not verified its phone.
    payout_number: str | None = None


@dataclass(frozen=True, slots=True)
class BorrowerContactFacts:
    """Published contract for notifications: how to reach a borrower and their marketing choice.

    `phone` is the SMS-proven sign-in number, else the onboarding mobile money number. `email`
    is the account's verified email, else the contact email from the credit questionnaire.
    """

    account_id: str
    phone: str | None
    email: str | None
    marketing_opt_in: bool
