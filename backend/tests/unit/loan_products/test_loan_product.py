"""PROD-001: LoanProduct version lifecycle (DRAFT -> PUBLISHED -> RETIRED) and maker-checker.

Rates and fees used here are TEST FIXTURES, not approved lending policy.
"""

from dataclasses import replace
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest

from lending.loan_products.domain.events import (
    LoanProductPublished,
    ProductDraftRevised,
    ProductVersionDrafted,
    ProductVersionRetired,
)
from lending.loan_products.domain.loan_product import (
    LoanProduct,
    MakerCheckerViolation,
    UnknownVersion,
    VersionStatus,
)
from lending.loan_products.domain.terms import InvalidProduct
from lending.shared.domain.model import DomainError, StateConflict
from tests.support import SUBMITTED_AT

from .test_terms import fixture_terms

DRAFTED_AT = SUBMITTED_AT
PUBLISHED_AT = DRAFTED_AT + timedelta(hours=1)
RETIRED_AT = PUBLISHED_AT + timedelta(days=30)


def new_product(product_id: str = "personal-loan") -> LoanProduct:
    product = LoanProduct.create(
        id=product_id, terms=fixture_terms(), drafted_by="maker-1", drafted_at=DRAFTED_AT
    )
    product.pull_events()
    return product


def published_product() -> LoanProduct:
    product = new_product()
    product.publish(
        1, approver_id="checker-1", approval_reference="POL-2026-001", published_at=PUBLISHED_AT
    )
    product.pull_events()
    return product


# --- Drafting ------------------------------------------------------------------------------


def test_create_drafts_version_one_and_emits_event() -> None:
    product = LoanProduct.create(
        id="personal-loan", terms=fixture_terms(), drafted_by="maker-1", drafted_at=DRAFTED_AT
    )

    [v1] = product.versions
    assert (v1.number, v1.status, v1.open_for_applications) == (1, VersionStatus.DRAFT, False)
    assert (v1.drafted_by, v1.drafted_at) == ("maker-1", DRAFTED_AT)
    assert v1.approval is None
    [event] = product.pull_events()
    assert isinstance(event, ProductVersionDrafted)
    assert (event.product_id, event.version, event.drafted_by) == ("personal-loan", 1, "maker-1")
    assert event.occurred_at == DRAFTED_AT
    assert event.terms == fixture_terms()


@pytest.mark.parametrize("product_id", ["", "Personal Loan", "-x", "a" * 65, "loan/1"])
def test_product_id_must_be_a_slug(product_id: str) -> None:
    with pytest.raises(InvalidProduct, match="product id"):
        LoanProduct.create(
            id=product_id, terms=fixture_terms(), drafted_by="maker-1", drafted_at=DRAFTED_AT
        )


def test_drafter_is_required() -> None:
    with pytest.raises(InvalidProduct, match="actor"):
        LoanProduct.create(
            id="personal-loan", terms=fixture_terms(), drafted_by="", drafted_at=DRAFTED_AT
        )


def test_timestamps_must_be_timezone_aware() -> None:
    with pytest.raises(DomainError, match="timezone-aware"):
        LoanProduct.create(
            id="personal-loan",
            terms=fixture_terms(),
            drafted_by="maker-1",
            drafted_at=datetime(2026, 10, 1, 9, 0),  # noqa: DTZ001 - deliberately naive
        )


def test_timestamps_are_normalised_to_utc() -> None:
    eat = timezone(timedelta(hours=3))
    product = LoanProduct.create(
        id="personal-loan",
        terms=fixture_terms(),
        drafted_by="maker-1",
        drafted_at=DRAFTED_AT.astimezone(eat),
    )
    assert product.versions[0].drafted_at.utcoffset() == timedelta(0)


def test_new_draft_after_publication_gets_next_version_number() -> None:
    product = published_product()

    v2 = product.draft_next(
        terms=fixture_terms(monthly_interest_rate=Decimal("17")),
        drafted_by="maker-1",
        drafted_at=PUBLISHED_AT,
    )

    assert v2.number == 2 and v2.status is VersionStatus.DRAFT
    assert [v.number for v in product.versions] == [1, 2]
    [event] = product.pull_events()
    assert isinstance(event, ProductVersionDrafted) and event.version == 2


def test_only_one_open_draft_at_a_time() -> None:
    product = new_product()
    with pytest.raises(StateConflict, match="draft"):
        product.draft_next(terms=fixture_terms(), drafted_by="maker-1", drafted_at=DRAFTED_AT)


def test_draft_is_editable() -> None:
    product = new_product()
    edited_at = DRAFTED_AT + timedelta(minutes=5)

    product.revise_draft(
        1,
        terms=fixture_terms(monthly_interest_rate=Decimal("20")),
        edited_by="maker-2",
        edited_at=edited_at,
    )

    [v1] = product.versions
    assert v1.terms.monthly_interest_rate == Decimal("20")
    assert v1.authors == frozenset({"maker-1", "maker-2"})
    assert v1.last_edited_at == edited_at
    [event] = product.pull_events()
    assert isinstance(event, ProductDraftRevised) and event.edited_by == "maker-2"


def test_published_version_is_immutable() -> None:
    product = published_product()
    before = product.versions[0]

    with pytest.raises(StateConflict, match="only a draft"):
        product.revise_draft(1, terms=fixture_terms(), edited_by="maker-1", edited_at=RETIRED_AT)

    assert product.versions[0] == before
    assert product.pull_events() == []


def test_retired_version_is_immutable() -> None:
    product = published_product()
    product.retire(1, actor_id="checker-1", reason="superseded", retired_at=RETIRED_AT)
    with pytest.raises(StateConflict):
        product.revise_draft(1, terms=fixture_terms(), edited_by="maker-1", edited_at=RETIRED_AT)


def test_unknown_version_is_reported() -> None:
    product = new_product()
    with pytest.raises(UnknownVersion):
        product.publish(
            9, approver_id="checker-1", approval_reference="POL-1", published_at=PUBLISHED_AT
        )


# --- Publishing (maker-checker) ------------------------------------------------------------


def test_publish_records_approval_and_opens_version_for_applications() -> None:
    product = new_product()

    product.publish(
        1, approver_id="checker-1", approval_reference=" POL-2026-001 ", published_at=PUBLISHED_AT
    )

    [v1] = product.versions
    assert v1.status is VersionStatus.PUBLISHED
    assert v1.open_for_applications
    assert v1.approval is not None
    assert v1.approval.approver_id == "checker-1"
    assert v1.approval.reference == "POL-2026-001"
    assert v1.approval.approved_at == PUBLISHED_AT
    [event] = product.pull_events()
    assert isinstance(event, LoanProductPublished)
    assert (event.version, event.approver_id, event.approval_reference) == (
        1,
        "checker-1",
        "POL-2026-001",
    )
    assert event.drafted_by == "maker-1"
    assert event.superseded_version is None
    assert event.terms == v1.terms
    assert event.occurred_at == PUBLISHED_AT


def test_drafter_cannot_approve_own_draft() -> None:
    product = new_product()
    with pytest.raises(MakerCheckerViolation):
        product.publish(
            1, approver_id="maker-1", approval_reference="POL-1", published_at=PUBLISHED_AT
        )
    assert product.versions[0].status is VersionStatus.DRAFT


def test_any_editor_of_the_draft_cannot_approve_it() -> None:
    product = new_product()
    product.revise_draft(1, terms=fixture_terms(), edited_by="maker-2", edited_at=DRAFTED_AT)
    with pytest.raises(MakerCheckerViolation):
        product.publish(
            1, approver_id="maker-2", approval_reference="POL-1", published_at=PUBLISHED_AT
        )


@pytest.mark.parametrize("reference", ["", "   "])
def test_publish_requires_an_approval_reference(reference: str) -> None:
    product = new_product()
    with pytest.raises(InvalidProduct, match="approval reference"):
        product.publish(
            1, approver_id="checker-1", approval_reference=reference, published_at=PUBLISHED_AT
        )


def test_publish_requires_an_approver() -> None:
    product = new_product()
    with pytest.raises(InvalidProduct, match="actor"):
        product.publish(1, approver_id="", approval_reference="POL-1", published_at=PUBLISHED_AT)


def test_publish_cannot_predate_last_edit() -> None:
    product = new_product()
    with pytest.raises(InvalidProduct, match="predate"):
        product.publish(
            1,
            approver_id="checker-1",
            approval_reference="POL-1",
            published_at=DRAFTED_AT - timedelta(seconds=1),
        )


def test_published_version_cannot_be_published_again() -> None:
    product = published_product()
    with pytest.raises(StateConflict):
        product.publish(
            1, approver_id="checker-2", approval_reference="POL-2", published_at=RETIRED_AT
        )


def test_publishing_v2_closes_v1_for_applications() -> None:
    product = published_product()
    product.draft_next(terms=fixture_terms(), drafted_by="maker-1", drafted_at=PUBLISHED_AT)
    product.pull_events()

    product.publish(2, approver_id="checker-1", approval_reference="POL-2", published_at=RETIRED_AT)

    v1, v2 = product.versions
    assert v1.status is VersionStatus.PUBLISHED and not v1.open_for_applications
    assert v2.status is VersionStatus.PUBLISHED and v2.open_for_applications
    assert v1.approval is not None and v1.approval.reference == "POL-2026-001"
    assert product.open_version == v2
    [event] = product.pull_events()
    assert isinstance(event, LoanProductPublished) and event.superseded_version == 1


# --- Retirement ----------------------------------------------------------------------------


def test_retire_closes_version_and_records_actor_reason_and_time() -> None:
    product = published_product()

    product.retire(1, actor_id="pm-9", reason=" superseded by v2 ", retired_at=RETIRED_AT)

    [v1] = product.versions
    assert v1.status is VersionStatus.RETIRED and not v1.open_for_applications
    assert v1.retirement is not None
    assert (v1.retirement.actor_id, v1.retirement.reason, v1.retirement.retired_at) == (
        "pm-9",
        "superseded by v2",
        RETIRED_AT,
    )
    assert v1.approval is not None  # approval history survives retirement
    assert product.open_version is None
    [event] = product.pull_events()
    assert isinstance(event, ProductVersionRetired)
    assert (event.version, event.actor_id, event.reason) == (1, "pm-9", "superseded by v2")


@pytest.mark.parametrize("author", ["maker-1", "maker-2"])
def test_author_of_a_version_cannot_retire_it(author: str) -> None:
    product = new_product()
    product.revise_draft(1, terms=fixture_terms(), edited_by="maker-2", edited_at=DRAFTED_AT)
    product.publish(1, approver_id="checker-1", approval_reference="P", published_at=PUBLISHED_AT)
    with pytest.raises(MakerCheckerViolation):
        product.retire(1, actor_id=author, reason="old", retired_at=RETIRED_AT)
    assert product.versions[0].status is VersionStatus.PUBLISHED


def test_draft_cannot_be_retired() -> None:
    product = new_product()
    with pytest.raises(StateConflict):
        product.retire(1, actor_id="pm-9", reason="no", retired_at=RETIRED_AT)


def test_retired_version_cannot_be_retired_again() -> None:
    product = published_product()
    product.retire(1, actor_id="pm-9", reason="old", retired_at=RETIRED_AT)
    with pytest.raises(StateConflict):
        product.retire(1, actor_id="pm-9", reason="old", retired_at=RETIRED_AT)


def test_retirement_requires_a_reason() -> None:
    product = published_product()
    with pytest.raises(InvalidProduct, match="reason"):
        product.retire(1, actor_id="pm-9", reason=" ", retired_at=RETIRED_AT)


def test_retirement_cannot_predate_publication() -> None:
    product = published_product()
    with pytest.raises(InvalidProduct, match="predate"):
        product.retire(
            1, actor_id="pm-9", reason="old", retired_at=PUBLISHED_AT - timedelta(seconds=1)
        )


def test_retiring_a_closed_published_version_keeps_newer_version_open() -> None:
    product = published_product()
    product.draft_next(terms=fixture_terms(), drafted_by="maker-1", drafted_at=PUBLISHED_AT)
    product.publish(2, approver_id="checker-1", approval_reference="POL-2", published_at=RETIRED_AT)

    product.retire(1, actor_id="pm-9", reason="old", retired_at=RETIRED_AT)

    assert product.open_version is not None and product.open_version.number == 2


def test_at_most_one_version_is_open_for_applications() -> None:
    product = published_product()
    for n in (2, 3):
        product.draft_next(terms=fixture_terms(), drafted_by="maker-1", drafted_at=RETIRED_AT)
        product.publish(
            n, approver_id="checker-1", approval_reference=f"POL-{n}", published_at=RETIRED_AT
        )
    assert [v.number for v in product.versions if v.open_for_applications] == [3]


# --- Reconstitution ------------------------------------------------------------------------


def test_reconstitution_round_trips_valid_state() -> None:
    product = published_product()
    copy = LoanProduct(id=product.id, versions=product.versions, version=3)
    assert copy.versions == product.versions and copy.version == 3


def test_reconstitution_rejects_inconsistent_state() -> None:
    v1 = published_product().versions[0]
    draft = new_product().versions[0]
    inconsistent = {
        "gap in numbering": [replace(v1, number=2)],
        "two drafts": [draft, replace(draft, number=2)],
        "two open versions": [v1, replace(v1, number=2)],
        "open draft": [replace(draft, open_for_applications=True)],
        "published without approval": [replace(v1, approval=None, open_for_applications=False)],
        "retired without retirement": [replace(v1, status=VersionStatus.RETIRED)],
        "self-approved": [replace(v1, authors=frozenset({"checker-1"}))],
    }
    for case, versions in inconsistent.items():
        with pytest.raises(DomainError):
            LoanProduct(id="personal-loan", versions=versions)
            pytest.fail(case)
