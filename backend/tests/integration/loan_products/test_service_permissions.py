"""PROD-001 permission matrix: who may draft, publish, retire and read loan products."""

from collections.abc import Callable

import pytest

from lending.loan_products.application.commands import ReviseDraft
from lending.loan_products.application.service import LoanProductService
from lending.loan_products.infrastructure.in_memory import InMemoryLoanProductStore
from lending.shared.application.errors import NotFound, PermissionDenied
from lending.shared.application.security import Actor, Role

from .test_loan_product_service import (
    PRODUCT,
    draft_cmd,
    fixture_terms,
    publish_cmd,
    publish_v1,
    retire_cmd,
)

READERS = ["officer", "borrower"]
NON_MANAGERS = [*READERS, "nobody", "checker"]
NON_APPROVERS = [*READERS, "nobody", "maker"]


@pytest.fixture
def nobody() -> Actor:
    return Actor("anon-1", frozenset())


def _actor(request: pytest.FixtureRequest, name: str) -> Actor:
    actor = request.getfixturevalue(name)
    assert isinstance(actor, Actor)
    return actor


# --- Drafting needs PRODUCT_MANAGER; publishing and retiring need PRODUCT_APPROVER -----------------------------------------


@pytest.mark.parametrize("who", NON_MANAGERS)
def test_only_product_managers_can_draft(
    service: LoanProductService,
    store: InMemoryLoanProductStore,
    request: pytest.FixtureRequest,
    who: str,
) -> None:
    with pytest.raises(PermissionDenied):
        service.draft_version(_actor(request, who), draft_cmd())
    assert store.products == {}


@pytest.mark.parametrize("who", NON_MANAGERS)
def test_only_product_managers_can_revise_drafts(
    service: LoanProductService, maker: Actor, request: pytest.FixtureRequest, who: str
) -> None:
    service.draft_version(maker, draft_cmd())
    command = ReviseDraft(
        idempotency_key="rev-1", product_id=PRODUCT, version=1, terms=fixture_terms()
    )
    with pytest.raises(PermissionDenied):
        service.revise_draft(_actor(request, who), command)


@pytest.mark.parametrize("who", NON_APPROVERS)
def test_only_product_approvers_can_publish(
    service: LoanProductService,
    store: InMemoryLoanProductStore,
    maker: Actor,
    request: pytest.FixtureRequest,
    who: str,
) -> None:
    service.draft_version(maker, draft_cmd())
    with pytest.raises(PermissionDenied):
        service.publish_version(_actor(request, who), publish_cmd())
    assert store.products[PRODUCT].versions[0].status == "draft"


@pytest.mark.parametrize("who", NON_APPROVERS)
def test_only_product_approvers_can_retire(
    service: LoanProductService,
    maker: Actor,
    checker: Actor,
    request: pytest.FixtureRequest,
    who: str,
) -> None:
    publish_v1(service, maker, checker)
    with pytest.raises(PermissionDenied):
        service.retire_version(_actor(request, who), retire_cmd())


def test_manager_who_is_also_approver_is_still_bound_by_maker_checker(
    service: LoanProductService,
) -> None:
    dual = Actor("staff-7", frozenset({Role.PRODUCT_MANAGER, Role.PRODUCT_APPROVER}))
    service.draft_version(dual, draft_cmd())
    with pytest.raises(Exception, match="did not draft"):
        service.publish_version(dual, publish_cmd())


# --- Reads ---------------------------------------------------------------------------------


def test_product_manager_sees_drafts(service: LoanProductService, maker: Actor) -> None:
    service.draft_version(maker, draft_cmd())
    view = service.get_product(maker, PRODUCT)
    assert [(v.version, v.status) for v in view.versions] == [(1, "draft")]


@pytest.mark.parametrize("who", READERS)
def test_readers_cannot_see_a_product_with_only_drafts(
    service: LoanProductService, maker: Actor, request: pytest.FixtureRequest, who: str
) -> None:
    service.draft_version(maker, draft_cmd())
    with pytest.raises(NotFound):
        service.get_product(_actor(request, who), PRODUCT)


@pytest.mark.parametrize("who", READERS)
def test_readers_see_published_versions_but_not_drafts(
    service: LoanProductService,
    maker: Actor,
    checker: Actor,
    request: pytest.FixtureRequest,
    who: str,
) -> None:
    publish_v1(service, maker, checker)
    service.draft_version(maker, draft_cmd(key="draft-2"))

    view = service.get_product(_actor(request, who), PRODUCT)

    assert [(v.version, v.status) for v in view.versions] == [(1, "published")]


@pytest.mark.parametrize("who", READERS)
def test_readers_see_retired_versions_existing_loans_may_pin(
    service: LoanProductService,
    maker: Actor,
    checker: Actor,
    request: pytest.FixtureRequest,
    who: str,
) -> None:
    publish_v1(service, maker, checker)
    service.retire_version(checker, retire_cmd())

    view = service.get_product(_actor(request, who), PRODUCT)

    assert [(v.version, v.status, v.open_for_applications) for v in view.versions] == [
        (1, "retired", False)
    ]


@pytest.mark.parametrize("who", ["maker", "checker", *READERS])
def test_unknown_product_is_not_found(
    service: LoanProductService, request: pytest.FixtureRequest, who: str
) -> None:
    with pytest.raises(NotFound):
        service.get_product(_actor(request, who), "nope")


def test_actor_without_a_role_cannot_read_products(
    service: LoanProductService, maker: Actor, checker: Actor, nobody: Actor
) -> None:
    publish_v1(service, maker, checker)
    with pytest.raises(PermissionDenied):
        service.get_product(nobody, PRODUCT)


@pytest.mark.parametrize(
    "call",
    [
        lambda s, a: s.draft_version(a, draft_cmd()),
        lambda s, a: s.publish_version(a, publish_cmd()),
        lambda s, a: s.retire_version(a, retire_cmd()),
        lambda s, a: s.get_product(a, PRODUCT),
    ],
    ids=["draft", "publish", "retire", "get_product"],
)
def test_permission_is_checked_before_existence(
    service: LoanProductService,
    nobody: Actor,
    call: Callable[[LoanProductService, Actor], object],
) -> None:
    # A caller without access must not learn whether a product exists.
    with pytest.raises(PermissionDenied):
        call(service, nobody)


def test_product_approver_sees_drafts_to_review_them(
    service: LoanProductService, maker: Actor, checker: Actor
) -> None:
    service.draft_version(maker, draft_cmd())
    view = service.get_product(checker, PRODUCT)
    assert [(v.version, v.status) for v in view.versions] == [(1, "draft")]


@pytest.mark.parametrize(
    "roles",
    [{Role.LOAN_OFFICER}, {Role.CREDIT_MANAGER}, {Role.AUDITOR}, {Role.PRODUCT_MANAGER}],
)
def test_staff_can_list_products(
    service: LoanProductService, maker: Actor, checker: Actor, roles: set[Role]
) -> None:
    publish_v1(service, maker, checker)
    [product] = service.list_products(Actor("staff-1", frozenset(roles)))
    assert product.product_id == PRODUCT


@pytest.mark.parametrize("who", ["borrower", "nobody"])
def test_borrowers_and_roleless_actors_cannot_list_products(
    service: LoanProductService, request: pytest.FixtureRequest, who: str
) -> None:
    with pytest.raises(PermissionDenied):
        service.list_products(_actor(request, who))


def test_list_hides_products_that_only_have_drafts_from_non_authors(
    service: LoanProductService, maker: Actor, officer: Actor
) -> None:
    service.draft_version(maker, draft_cmd())
    assert service.list_products(officer) == []
    assert [p.product_id for p in service.list_products(maker)] == [PRODUCT]
