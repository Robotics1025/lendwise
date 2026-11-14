"""Support tickets through the application service, on memory and PostgreSQL."""

from __future__ import annotations

import itertools
from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest

from lending.shared.application.errors import (
    IdempotencyConflict,
    InvalidRequest,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.security import Actor, Role
from lending.shared.domain.model import DomainError
from lending.support.application.errors import TicketClosed, TooManyOpenTickets
from lending.support.application.service import SupportService
from lending.support.domain.ticket import ACKNOWLEDGEMENT
from lending.support.infrastructure.in_memory import InMemorySupportStore
from lending.support.infrastructure.postgres import PostgresSupportStore
from tests.support import FixedClock

T0 = datetime(2026, 11, 12, 8, 0, tzinfo=UTC)
BORROWER = Actor("borrower-1", frozenset({Role.BORROWER}))
OTHER = Actor("borrower-2", frozenset({Role.BORROWER}))
OPS = Actor("ops-1", frozenset({Role.OPERATIONS}), display_name="Amina")
OFFICER = Actor("officer-1", frozenset({Role.LOAN_OFFICER}))
AUDITOR = Actor("auditor-1", frozenset({Role.AUDITOR}))
PRODUCT = Actor("pm-1", frozenset({Role.PRODUCT_MANAGER}))

Store = InMemorySupportStore | PostgresSupportStore


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock(T0)


@pytest.fixture
def service(support_store: Store, clock: FixedClock) -> SupportService:
    counter = itertools.count(1)
    return SupportService(
        uow_factory=support_store.unit_of_work,
        clock=clock,
        references=lambda: f"LW-T{next(counter):05d}",
    )


def _open(service: SupportService, actor: Actor = BORROWER, subject: str = "Payout late") -> str:
    return service.open_ticket(actor, "payout", subject, "I have not received my money").id


def test_a_borrower_opens_a_ticket_with_an_acknowledgement(service: SupportService) -> None:
    view = service.open_ticket(BORROWER, "payout", "  Payout late ", " Where is it? ")
    assert (view.reference, view.category, view.subject, view.status) == (
        "LW-T00001",
        "payout",
        "Payout late",
        "open",
    )
    assert view.created_at == view.updated_at == T0.isoformat()
    assert view.unread_count == 0
    assert view.last_message is not None and view.last_message.author == "system"
    detail = service.my_ticket(BORROWER, view.id)
    assert [(m.author, m.author_name, m.body) for m in detail.messages] == [
        ("borrower", None, "Where is it?"),
        ("system", None, ACKNOWLEDGEMENT),
    ]


def test_bad_input_is_refused(service: SupportService) -> None:
    with pytest.raises(InvalidRequest):
        service.open_ticket(BORROWER, "complaint", "Hello", "Hi")
    with pytest.raises(DomainError):
        service.open_ticket(BORROWER, "loan", "Hi", "Hi")
    with pytest.raises(PermissionDenied):
        service.open_ticket(OPS, "loan", "Hello", "Hi")


def test_a_borrower_has_at_most_three_open_tickets(service: SupportService) -> None:
    first = _open(service)
    _open(service)
    _open(service)
    with pytest.raises(TooManyOpenTickets):
        _open(service)
    service.close(BORROWER, first)
    _open(service)
    _open(service, OTHER)  # the limit is per borrower


def test_an_idempotency_key_replays_the_ticket(service: SupportService) -> None:
    first = service.open_ticket(BORROWER, "loan", "Hello", "Hi", "support-key-1")
    again = service.open_ticket(BORROWER, "loan", "Hello", "Hi", "support-key-1")
    assert again == first
    assert len(service.my_tickets(BORROWER).items) == 1
    with pytest.raises(IdempotencyConflict):
        service.open_ticket(BORROWER, "loan", "Hello", "Different", "support-key-1")


def test_borrowers_list_their_own_tickets_newest_activity_first(
    service: SupportService, clock: FixedClock
) -> None:
    older = _open(service, subject="Older")
    clock.current = T0 + timedelta(minutes=1)
    newer = _open(service, subject="Newer")
    _open(service, OTHER)
    assert [t.id for t in service.my_tickets(BORROWER).items] == [newer, older]
    clock.current = T0 + timedelta(minutes=2)
    service.post_message(BORROWER, older, "Any news?", "key-00001-auto")
    assert [t.id for t in service.my_tickets(BORROWER).items] == [older, newer]


def test_someone_elses_or_an_unknown_ticket_is_not_found(service: SupportService) -> None:
    ticket = _open(service)
    for call in (
        lambda: service.my_ticket(OTHER, ticket),
        lambda: service.post_message(OTHER, ticket, "Hi", "key-00002-auto"),
        lambda: service.close(OTHER, ticket),
        lambda: service.my_ticket(BORROWER, "not-a-uuid"),
        lambda: service.ticket(OPS, "00000000-0000-4000-8000-000000000000"),
    ):
        with pytest.raises(NotFound):
            call()


def test_a_staff_reply_is_unread_until_the_borrower_opens_the_ticket(
    service: SupportService, clock: FixedClock
) -> None:
    ticket = _open(service)
    clock.current = T0 + timedelta(minutes=3)
    reply = service.reply(OPS, ticket, "We are checking with the network", "key-00003-auto")
    assert (reply.author, reply.author_name) == ("staff", "Amina")
    [listed] = service.my_tickets(BORROWER).items
    assert (listed.status, listed.unread_count) == ("answered", 1)
    assert listed.updated_at == clock.current.isoformat()
    assert listed.last_message is not None
    assert (listed.last_message.author, listed.last_message.body) == (
        "staff",
        "We are checking with the network",
    )
    detail = service.my_ticket(BORROWER, ticket)
    assert detail.unread_count == 0
    assert service.my_tickets(BORROWER).items[0].unread_count == 0


def test_a_staff_member_without_a_name_signs_as_lendwise_support(
    service: SupportService,
) -> None:
    ticket = _open(service)
    assert (
        service.reply(OFFICER, ticket, "Hello", "key-00004-auto").author_name == "LendWise support"
    )


def test_a_borrower_message_reopens_and_staff_unread_counts_it(service: SupportService) -> None:
    ticket = _open(service)
    service.reply(OPS, ticket, "Done", "key-00005-auto")
    message = service.post_message(BORROWER, ticket, "Not yet", "key-00006-auto")
    assert (message.author, message.author_name, message.body) == ("borrower", None, "Not yet")
    [item] = service.list_tickets(OPS).items
    assert (item.status, item.borrower_id, item.staff_unread_count) == ("open", "borrower-1", 1)
    detail = service.ticket(OPS, ticket)
    assert detail.staff_unread_count == 0
    assert [m.body for m in detail.messages][-1] == "Not yet"


def test_auditors_read_without_marking_anything(service: SupportService) -> None:
    ticket = _open(service)
    assert service.ticket(AUDITOR, ticket).staff_unread_count == 1
    assert service.list_tickets(AUDITOR).items[0].staff_unread_count == 1
    with pytest.raises(PermissionDenied):
        service.reply(AUDITOR, ticket, "Hello", "key-00007-auto")
    with pytest.raises(PermissionDenied):
        service.set_status(AUDITOR, ticket, "closed", "key-00008-auto")
    with pytest.raises(PermissionDenied):
        service.list_tickets(PRODUCT)
    with pytest.raises(PermissionDenied):
        service.list_tickets(BORROWER)


def test_closed_tickets_take_no_messages_until_staff_reopen(service: SupportService) -> None:
    ticket = _open(service)
    assert service.close(BORROWER, ticket).status == "closed"
    assert service.close(BORROWER, ticket).status == "closed"
    with pytest.raises(TicketClosed):
        service.post_message(BORROWER, ticket, "Hello?", "key-00009-auto")
    with pytest.raises(TicketClosed):
        service.reply(OPS, ticket, "Hello", "key-00010-auto")
    assert service.set_status(OPS, ticket, "open", "key-00011-auto").status == "open"
    service.post_message(BORROWER, ticket, "Thanks", "key-00012-auto")


def test_staff_actions_are_audited(service: SupportService, support_store: Store) -> None:
    ticket = _open(service)
    service.reply(OPS, ticket, "Hello", "key-00013-auto")
    service.set_status(OPS, ticket, "closed", "key-00014-auto")
    service.set_status(OPS, ticket, "closed", "key-00015-auto")  # no change, no entry
    with support_store.unit_of_work() as uow:
        entries = uow.audit.for_ticket(UUID(ticket))
    assert [(e.actor_id, e.action, dict(e.detail).get("status")) for e in entries] == [
        ("ops-1", "support.replied", None),
        ("ops-1", "support.status_changed", "closed"),
    ]
    assert {e.borrower_id for e in entries} == {"borrower-1"}


def test_a_staff_reply_reaches_the_outbox_for_notifications(
    service: SupportService, support_store: Store
) -> None:
    ticket = _open(service)
    service.reply(OPS, ticket, "x" * 150, "key-00016-auto")
    records = support_store.outbox_feed().after(0, 100)
    assert [r.event_type for r in records] == ["TicketOpened", "StaffReplied"]
    payload = records[-1].payload
    assert (payload["ticket_id"], payload["borrower_id"]) == (ticket, "borrower-1")
    assert payload["preview"] == "x" * 100


def test_staff_page_through_tickets_by_status(service: SupportService, clock: FixedClock) -> None:
    ids = []
    for minute, actor in enumerate((BORROWER, BORROWER, OTHER, OTHER)):
        clock.current = T0 + timedelta(minutes=minute)
        ids.append(_open(service, actor))
    clock.current = T0 + timedelta(minutes=10)
    service.reply(OPS, ids[0], "Answer", "key-00017-auto")
    first = service.list_tickets(OPS, limit=2)
    assert [t.id for t in first.items] == [ids[0], ids[3]]
    assert first.next_cursor is not None
    second = service.list_tickets(OPS, cursor=first.next_cursor, limit=2)
    assert [t.id for t in second.items] == [ids[2], ids[1]]
    assert second.next_cursor is None
    assert [t.id for t in service.list_tickets(OPS, status="answered").items] == [ids[0]]
    assert len(service.list_tickets(OPS, status="open").items) == 3
    with pytest.raises(InvalidRequest):
        service.list_tickets(OPS, status="pending")
    with pytest.raises(InvalidRequest):
        service.list_tickets(OPS, cursor="not a cursor")
    with pytest.raises(InvalidRequest):
        service.list_tickets(OPS, limit=0)
