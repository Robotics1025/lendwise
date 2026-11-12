"""Application lists with keyset pagination (plan Task B5), in memory and on PostgreSQL."""

from __future__ import annotations

import base64
from collections.abc import Callable, Iterator
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from lending.main import create_app
from lending.origination.application.commands import AssignApplication
from lending.origination.application.ports import UnitOfWork
from lending.origination.application.service import OriginationService
from lending.origination.infrastructure.in_memory import InMemoryProductCatalog
from lending.shared.application.errors import InvalidRequest, PermissionDenied
from lending.shared.application.security import Actor, Role
from lending.shared.presentation.auth import DevHeaderAuthenticator
from tests.support import FixedClock, make_origination_service

from .test_http_api import BORROWER, OFFICER
from .test_origination_service import submit_cmd


@pytest.fixture
def any_service(
    uow_factory: Callable[[], UnitOfWork], clock: FixedClock, catalog: InMemoryProductCatalog
) -> OriginationService:
    """Listing needs many applications per borrower, so the one-at-a-time rule is off."""
    return make_origination_service(
        uow_factory=uow_factory, catalog=catalog, clock=clock, one_loan_at_a_time=False
    )


def page_ids(pages: list[list[str]]) -> list[str]:
    return [i for page in pages for i in page]


def all_pages(fetch: Callable[[str | None], tuple[list[str], str | None]]) -> list[list[str]]:
    pages, cursor = [], None
    while True:
        ids, cursor = fetch(cursor)
        pages.append(ids)
        if cursor is None:
            return pages


def test_borrower_list_returns_only_own_newest_first(
    any_service: OriginationService,
    clock: FixedClock,
    borrower: Actor,
    other_borrower: Actor,
) -> None:
    first = any_service.submit(borrower, submit_cmd("k-1"))
    clock.current += timedelta(minutes=1)
    any_service.submit(other_borrower, submit_cmd("k-1", borrower_id="borrower-2"))
    clock.current += timedelta(minutes=1)
    second = any_service.submit(borrower, submit_cmd("k-2"))

    page = any_service.list_mine(borrower, cursor=None, limit=20)

    assert [v.id for v in page.items] == [second.id, first.id]
    assert page.next_cursor is None
    # List items for borrowers carry no applicant profile.
    assert all(v.applicant is None for v in page.items)


def test_identical_submitted_at_pages_without_duplicates_or_gaps(
    any_service: OriginationService, borrower: Actor, officer: Actor
) -> None:
    created = {any_service.submit(borrower, submit_cmd(f"key-{n}")).id for n in range(25)}

    def fetch(cursor: str | None) -> tuple[list[str], str | None]:
        page = any_service.list_mine(borrower, cursor=cursor, limit=10)
        return [v.id for v in page.items], page.next_cursor

    pages = all_pages(fetch)

    assert [len(p) for p in pages] == [10, 10, 5]
    ids = page_ids(pages)
    assert len(ids) == len(set(ids)) == 25 and set(ids) == created
    # Ties on submitted_at are broken by id, descending.
    assert ids == sorted(ids, key=lambda i: int(i.replace("-", ""), 16), reverse=True)

    def staff_fetch(cursor: str | None) -> tuple[list[str], str | None]:
        page = any_service.list_applications(
            officer, statuses=(), assignee=None, cursor=cursor, limit=10
        )
        return [v.id for v in page.items], page.next_cursor

    assert page_ids(all_pages(staff_fetch)) == ids


def test_officer_list_filters_by_status_and_assignee(
    any_service: OriginationService, clock: FixedClock, borrower: Actor, officer: Actor
) -> None:
    a = any_service.submit(borrower, submit_cmd("k-1"))
    clock.current += timedelta(minutes=1)
    b = any_service.submit(borrower, submit_cmd("k-2"))
    any_service.assign(
        officer,
        AssignApplication(idempotency_key="as-1", application_id=b.id, assignee_id="officer-1"),
    )

    submitted = any_service.list_applications(
        officer, statuses=("submitted",), assignee=None, cursor=None, limit=20
    )
    mine = any_service.list_applications(officer, statuses=(), assignee="me", cursor=None, limit=20)
    open_items = any_service.list_applications(
        officer, statuses=("submitted", "in_review"), assignee=None, cursor=None, limit=20
    )

    assert [v.id for v in submitted.items] == [a.id]
    assert [v.id for v in mine.items] == [b.id]
    assert [v.id for v in open_items.items] == [b.id, a.id]
    # Staff list items include the applicant profile and staff decision fields.
    assert all(v.applicant is not None for v in open_items.items)


@pytest.mark.parametrize(
    "cursor",
    [
        "not-base64!",
        base64.urlsafe_b64encode(b"2026-10-01T09:00:00+00:00").decode(),
        base64.urlsafe_b64encode(b"yesterday|7f1c8a2e-0000-0000-0000-000000000000").decode(),
        base64.urlsafe_b64encode(
            b"2026-10-01T09:00:00|7f1c8a2e-0000-0000-0000-000000000000"
        ).decode(),
        base64.urlsafe_b64encode(b"2026-10-01T09:00:00+00:00|not-a-uuid").decode(),
    ],
)
def test_tampered_cursor_is_rejected(
    any_service: OriginationService, borrower: Actor, cursor: str
) -> None:
    with pytest.raises(InvalidRequest, match="cursor"):
        any_service.list_mine(borrower, cursor=cursor, limit=10)


@pytest.mark.parametrize("limit", [0, 101])
def test_limit_outside_1_to_100_is_rejected(
    any_service: OriginationService, borrower: Actor, limit: int
) -> None:
    with pytest.raises(InvalidRequest, match="limit"):
        any_service.list_mine(borrower, cursor=None, limit=limit)


def test_unknown_status_filter_is_rejected(any_service: OriginationService, officer: Actor) -> None:
    with pytest.raises(InvalidRequest, match="status"):
        any_service.list_applications(
            officer, statuses=("pending",), assignee=None, cursor=None, limit=10
        )


@pytest.mark.parametrize("roles", [{Role.BORROWER}, {Role.PRODUCT_MANAGER}, set()])
def test_only_origination_staff_list_all_applications(
    any_service: OriginationService, roles: set[Role]
) -> None:
    with pytest.raises(PermissionDenied):
        any_service.list_applications(
            Actor("x", frozenset(roles)), statuses=(), assignee=None, cursor=None, limit=10
        )


def test_staff_without_borrower_role_cannot_use_the_borrower_list(
    any_service: OriginationService, officer: Actor
) -> None:
    with pytest.raises(PermissionDenied):
        any_service.list_mine(officer, cursor=None, limit=10)


# --- HTTP ----------------------------------------------------------------------------------


@pytest.fixture
def http(
    uow_factory: Callable[[], UnitOfWork],
    clock: FixedClock,
    catalog: InMemoryProductCatalog,
) -> Iterator[TestClient]:
    service = make_origination_service(
        uow_factory=uow_factory, catalog=catalog, clock=clock, one_loan_at_a_time=False
    )
    with TestClient(
        create_app(origination_service=service, authenticator=DevHeaderAuthenticator())
    ) as client:
        yield client


def test_http_lists_page_through_identical_timestamps(
    http: TestClient, any_service: OriginationService, borrower: Actor
) -> None:
    # `any_service` and `http` share the same store through `uow_factory`.
    for n in range(25):
        any_service.submit(borrower, submit_cmd(f"key-{n}"))

    ids: list[str] = []
    cursor: str | None = None
    for _ in range(3):
        params: dict[str, str | int] = {"limit": 10}
        if cursor:
            params["cursor"] = cursor
        body = http.get("/v1/me/loan-applications", params=params, headers=BORROWER).json()
        ids += [item["id"] for item in body["items"]]
        cursor = body["next_cursor"]
    assert cursor is None and len(set(ids)) == 25
    assert all(item["applicant"] is None for item in body["items"])

    staff = http.get(
        "/v1/loan-applications", params={"status": "submitted", "limit": 5}, headers=OFFICER
    ).json()
    assert len(staff["items"]) == 5 and staff["next_cursor"] is not None
    assert staff["items"][0]["applicant"] is not None


def test_http_list_errors(http: TestClient) -> None:
    assert (
        http.get("/v1/me/loan-applications", params={"cursor": "%%%"}, headers=BORROWER).status_code
        == 422
    )
    assert (
        http.get("/v1/me/loan-applications", params={"limit": 101}, headers=BORROWER).status_code
        == 422
    )
    assert http.get("/v1/loan-applications", headers=BORROWER).status_code == 403
    assert http.get("/v1/loan-applications").status_code == 401
    response = http.get("/v1/loan-applications", params={"status": "nope"}, headers=OFFICER)
    assert (response.status_code, response.json()["error"]) == (422, "invalid_request")
