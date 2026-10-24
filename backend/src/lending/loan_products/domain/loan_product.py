"""LoanProduct aggregate: versioned loan terms with maker-checker publication. See PROD-001.

Lifecycle of a version: DRAFT -> PUBLISHED -> RETIRED.

- Only a draft is editable; published and retired versions are immutable.
- A product has at most one draft at a time, numbered latest + 1.
- Publishing needs an approver who did not author the draft, plus an approval reference.
- Several published versions may coexist (existing loans pin a version), but only the most
  recently published one is open for new applications. Retiring a version closes it.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass, replace
from datetime import datetime
from enum import StrEnum

from lending.loan_products.domain.events import (
    LoanProductPublished,
    ProductDraftRevised,
    ProductVersionDrafted,
    ProductVersionRetired,
)
from lending.loan_products.domain.terms import InvalidProduct, VersionTerms
from lending.shared.domain.model import AggregateRoot, DomainError, StateConflict, require_utc

_PRODUCT_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,63}")


class MakerCheckerViolation(DomainError):
    """The approver of a version also authored it."""


class UnknownVersion(DomainError):
    pass


class VersionStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"
    RETIRED = "retired"


def _actor(actor_id: str) -> str:
    if not isinstance(actor_id, str) or not actor_id.strip():
        raise InvalidProduct("an actor id is required")
    return actor_id


def _text(value: str, what: str) -> str:
    text = value.strip() if isinstance(value, str) else ""
    if not text:
        raise InvalidProduct(f"{what} is required")
    return text


@dataclass(frozen=True, slots=True)
class Approval:
    """The human sign-off that made a version available."""

    approver_id: str
    reference: str
    approved_at: datetime


@dataclass(frozen=True, slots=True)
class Retirement:
    actor_id: str
    reason: str
    retired_at: datetime


@dataclass(frozen=True, slots=True)
class ProductVersion:
    """One immutable snapshot of a product version; the aggregate swaps snapshots on change."""

    number: int
    terms: VersionTerms
    status: VersionStatus
    drafted_by: str
    drafted_at: datetime
    # Everyone who drafted or edited this version; none of them may approve it.
    authors: frozenset[str]
    last_edited_at: datetime
    approval: Approval | None = None
    retirement: Retirement | None = None
    open_for_applications: bool = False

    @property
    def published_at(self) -> datetime | None:
        return self.approval.approved_at if self.approval is not None else None


class LoanProduct(AggregateRoot):
    def __init__(self, *, id: str, versions: Iterable[ProductVersion], version: int = 0) -> None:
        """Reconstitute a product. Use `create` to start a new one."""
        super().__init__()
        self._id = id
        self._versions = list(versions)
        self._check_consistency()
        # Optimistic concurrency token, managed by the persistence adapter.
        self.version = version

    @classmethod
    def create(
        cls, *, id: str, terms: VersionTerms, drafted_by: str, drafted_at: datetime
    ) -> LoanProduct:
        if not isinstance(id, str) or not _PRODUCT_ID.fullmatch(id):
            raise InvalidProduct(
                "product id must be 1-64 lowercase letters, digits or hyphens, "
                f"starting with a letter or digit; got {id!r}"
            )
        product = cls(id=id, versions=())
        product._add_draft(terms, drafted_by, drafted_at)
        return product

    # --- Commands ------------------------------------------------------------------------

    def draft_next(
        self, *, terms: VersionTerms, drafted_by: str, drafted_at: datetime
    ) -> ProductVersion:
        """Start a new draft numbered latest + 1. Published versions are never edited."""
        draft = self.draft
        if draft is not None:
            raise StateConflict(
                f"product {self._id} v{draft.number} is still a draft; revise it instead"
            )
        return self._add_draft(terms, drafted_by, drafted_at)

    def revise_draft(
        self, number: int, *, terms: VersionTerms, edited_by: str, edited_at: datetime
    ) -> ProductVersion:
        current = self._require(number, VersionStatus.DRAFT, "edited")
        edited_by = _actor(edited_by)
        edited_at = require_utc(edited_at, "edited_at")
        revised = replace(
            current,
            terms=terms,
            authors=current.authors | {edited_by},
            last_edited_at=max(current.last_edited_at, edited_at),
        )
        self._put(revised)
        self._record(
            ProductDraftRevised(
                occurred_at=edited_at,
                product_id=self._id,
                version=number,
                edited_by=edited_by,
                terms=terms,
            )
        )
        return revised

    def publish(
        self, number: int, *, approver_id: str, approval_reference: str, published_at: datetime
    ) -> ProductVersion:
        draft = self._require(number, VersionStatus.DRAFT, "published")
        approval = Approval(
            approver_id=_actor(approver_id),
            reference=_text(approval_reference, "approval reference"),
            approved_at=require_utc(published_at, "published_at"),
        )
        if approval.approver_id in draft.authors:
            raise MakerCheckerViolation(
                "a version must be approved by someone who did not draft or edit it"
            )
        if approval.approved_at < draft.last_edited_at:
            raise InvalidProduct("publication cannot predate the last edit of the draft")

        superseded = self.open_version
        if superseded is not None:
            self._put(replace(superseded, open_for_applications=False))
        published = replace(
            draft, status=VersionStatus.PUBLISHED, approval=approval, open_for_applications=True
        )
        self._put(published)
        self._record(
            LoanProductPublished(
                occurred_at=approval.approved_at,
                product_id=self._id,
                version=number,
                terms=published.terms,
                drafted_by=published.drafted_by,
                approver_id=approval.approver_id,
                approval_reference=approval.reference,
                superseded_version=superseded.number if superseded is not None else None,
            )
        )
        return published

    def retire(
        self, number: int, *, actor_id: str, reason: str, retired_at: datetime
    ) -> ProductVersion:
        current = self._require(number, VersionStatus.PUBLISHED, "retired")
        if actor_id in current.authors:
            raise MakerCheckerViolation("an author cannot retire their own version")
        retirement = Retirement(
            actor_id=_actor(actor_id),
            reason=_text(reason, "retirement reason"),
            retired_at=require_utc(retired_at, "retired_at"),
        )
        published_at = current.published_at
        if published_at is None:
            raise DomainError(f"product {self._id} v{number} is published without an approval")
        if retirement.retired_at < published_at:
            raise InvalidProduct("retirement cannot predate publication")
        retired = replace(
            current,
            status=VersionStatus.RETIRED,
            retirement=retirement,
            open_for_applications=False,
        )
        self._put(retired)
        self._record(
            ProductVersionRetired(
                occurred_at=retirement.retired_at,
                product_id=self._id,
                version=number,
                actor_id=retirement.actor_id,
                reason=retirement.reason,
            )
        )
        return retired

    # --- Queries -------------------------------------------------------------------------

    @property
    def id(self) -> str:
        return self._id

    @property
    def versions(self) -> tuple[ProductVersion, ...]:
        return tuple(self._versions)

    @property
    def latest(self) -> ProductVersion | None:
        return self._versions[-1] if self._versions else None

    @property
    def draft(self) -> ProductVersion | None:
        return next((v for v in self._versions if v.status is VersionStatus.DRAFT), None)

    @property
    def open_version(self) -> ProductVersion | None:
        return next((v for v in self._versions if v.open_for_applications), None)

    def find(self, number: int) -> ProductVersion | None:
        return next((v for v in self._versions if v.number == number), None)

    # --- Internals -----------------------------------------------------------------------

    def _add_draft(
        self, terms: VersionTerms, drafted_by: str, drafted_at: datetime
    ) -> ProductVersion:
        if not isinstance(terms, VersionTerms):
            raise InvalidProduct("terms are required")
        drafted_by = _actor(drafted_by)
        drafted_at = require_utc(drafted_at, "drafted_at")
        latest = self.latest
        draft = ProductVersion(
            number=1 if latest is None else latest.number + 1,
            terms=terms,
            status=VersionStatus.DRAFT,
            drafted_by=drafted_by,
            drafted_at=drafted_at,
            authors=frozenset({drafted_by}),
            last_edited_at=drafted_at,
        )
        self._versions.append(draft)
        self._record(
            ProductVersionDrafted(
                occurred_at=drafted_at,
                product_id=self._id,
                version=draft.number,
                drafted_by=drafted_by,
                terms=terms,
            )
        )
        return draft

    def _check_consistency(self) -> None:
        """Reject stored state that no sequence of commands could have produced."""
        if [v.number for v in self._versions] != list(range(1, len(self._versions) + 1)):
            raise DomainError(f"product {self._id} versions must be numbered 1..n")
        drafts = [v for v in self._versions if v.status is VersionStatus.DRAFT]
        if len(drafts) > 1:
            raise DomainError(f"product {self._id} has more than one draft")
        if sum(v.open_for_applications for v in self._versions) > 1:
            raise DomainError(f"product {self._id} has more than one version open")
        for v in self._versions:
            if v.open_for_applications and v.status is not VersionStatus.PUBLISHED:
                raise DomainError(f"product {self._id} v{v.number} is open but not published")
            if (v.status is VersionStatus.DRAFT) != (v.approval is None):
                raise DomainError(f"product {self._id} v{v.number} approval contradicts status")
            if (v.status is VersionStatus.RETIRED) != (v.retirement is not None):
                raise DomainError(f"product {self._id} v{v.number} retirement contradicts status")
            if v.approval is not None and v.approval.approver_id in v.authors:
                raise MakerCheckerViolation(f"product {self._id} v{v.number} was self-approved")

    def _require(self, number: int, status: VersionStatus, action: str) -> ProductVersion:
        current = self.find(number)
        if current is None:
            raise UnknownVersion(f"product {self._id} has no version {number}")
        if current.status is not status:
            qualifier = "only a draft" if status is VersionStatus.DRAFT else f"only {status.value}"
            raise StateConflict(
                f"product {self._id} v{number} is {current.status.value}; "
                f"{qualifier} version can be {action}"
            )
        return current

    def _put(self, updated: ProductVersion) -> None:
        index = next(i for i, v in enumerate(self._versions) if v.number == updated.number)
        self._versions[index] = updated
