"""Staff reads of the loan book: detail, payments, collections, portfolio, and reconciling.

Runs on the in-memory store and on PostgreSQL. Amounts are TEST FIXTURES, not lending policy.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime, timedelta

import pytest

from lending.servicing.application.ports import UnitOfWork
from lending.shared.application.errors import InvalidRequest, NotFound, PermissionDenied
from lending.shared.application.security import Actor, Role
from tests.servicing_support import BORROWER, PHONE, Harness, offer

OTHER = "00000000-0000-4000-8000-000000000002"
OTHER_PHONE = "+256701000222"
ME = Actor(BORROWER, frozenset({Role.BORROWER}))
OPS = Actor("ops-1", frozenset({Role.OPERATIONS}))
OFFICER = Actor("officer-1", frozenset({Role.LOAN_OFFICER}))
AUDITOR = Actor("auditor-1", frozenset({Role.AUDITOR}))
PRODUCT = Actor("pm-1", frozenset({Role.PRODUCT_MANAGER}))
# Ten days after the first instalment (2026-12-01) fell due.
TEN_DAYS_LATE = datetime(2026, 12, 11, 9, 0, tzinfo=UTC)


def two_loans(uow: Callable[[], UnitOfWork]) -> tuple[Harness, str, str]:
    """BORROWER and OTHER each hold an active, paid-out loan; OTHER has repaid 55,000."""
    h = Harness(uow_factory=uow)
    h.numbers.numbers[OTHER] = OTHER_PHONE
    h.offers.items.extend([offer(), offer(OTHER)])
    [mine] = h.service.list_loans(OPS, None, borrower_id=BORROWER)
    [theirs] = h.service.list_loans(OPS, None, borrower_id=OTHER)
    h.clock.current += timedelta(hours=1)
    h.service.repay(Actor(OTHER, frozenset({Role.BORROWER})), theirs.id, "55000", "key-00000010")
    return h, mine.id, theirs.id


def test_loan_detail_has_schedule_payments_and_balanced_journal(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, _, theirs = two_loans(servicing_uow)
    detail = h.service.loan_detail(OFFICER, theirs)
    assert detail.loan.id == theirs and detail.loan.paid == "55000"
    assert [i.status for i in detail.loan.instalments] == ["paid", "due"]
    assert [(p.kind, p.status) for p in detail.payments] == [
        ("repayment", "succeeded"),
        ("payout", "succeeded"),
    ]
    assert [e.memo for e in detail.journal] == ["Loan paid out", "Repayment received"]
    for entry in detail.journal:
        debits = sum(int(line.debit) for line in entry.lines)
        assert debits == sum(int(line.credit) for line in entry.lines) and debits > 0
    assert detail.loan.pay_to == "*" * 10 + "222"
    assert all(p.msisdn == "*" * 10 + "222" for p in detail.payments)
    assert h.service.loan_detail(OPS, theirs).payments[0].msisdn == OTHER_PHONE


def test_loan_detail_of_an_unknown_loan_is_not_found(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, _, _ = two_loans(servicing_uow)
    with pytest.raises(NotFound):
        h.service.loan_detail(OFFICER, "00000000-0000-4000-8000-00000000dead")
    with pytest.raises(NotFound):
        h.service.loan_detail(OFFICER, "not-a-uuid")


def test_the_loan_list_filters_by_borrower_and_masks_numbers(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, mine, _ = two_loans(servicing_uow)
    [loan] = h.service.list_loans(OFFICER, None, borrower_id=BORROWER)
    assert loan.id == mine and loan.pay_to == "*" * 10 + "456"
    assert h.service.list_loans(OPS, None, borrower_id=BORROWER)[0].pay_to == PHONE
    assert h.service.list_loans(OFFICER, "active", borrower_id="nobody") == []
    assert len(h.service.list_loans(OFFICER, None)) == 2


def test_payments_list_every_attempt_with_filters_and_pages(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, _, theirs = two_loans(servicing_uow)
    page = h.service.list_payments(AUDITOR)
    assert len(page.items) == 3 and page.next_offset is None
    assert page.items[0].kind == "repayment" and page.items[0].loan_id == theirs
    assert page.items[0].borrower_id == OTHER and page.items[0].msisdn.endswith("222")
    assert page.items[0].msisdn.startswith("*")
    payouts = h.service.list_payments(AUDITOR, kind="payout")
    assert [p.kind for p in payouts.items] == ["payout", "payout"]
    assert h.service.list_payments(AUDITOR, status="pending").items == ()
    first = h.service.list_payments(AUDITOR, limit=2)
    assert len(first.items) == 2 and first.next_offset == 2
    rest = h.service.list_payments(AUDITOR, limit=2, offset=2)
    assert len(rest.items) == 1 and rest.next_offset is None
    with pytest.raises(InvalidRequest):
        h.service.list_payments(AUDITOR, status="lost")
    with pytest.raises(InvalidRequest):
        h.service.list_payments(AUDITOR, kind="refund")
    with pytest.raises(InvalidRequest):
        h.service.list_payments(AUDITOR, limit=0)


def test_collections_list_overdue_loans_most_overdue_first(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, mine, theirs = two_loans(servicing_uow)
    assert h.service.collections(OFFICER).items == ()
    h.clock.current = TEN_DAYS_LATE
    [item] = h.service.collections(OFFICER).items  # OTHER paid the first instalment
    assert item.loan_id == mine and item.borrower_id == BORROWER
    assert item.days_overdue == 10 and item.bucket == "8-30"
    assert item.amount_overdue == "55000" and item.balance == "110000"
    assert item.next_due_date == "2026-12-01" and item.pay_to == "*" * 10 + "456"
    h.clock.current = datetime(2027, 1, 3, 9, 0, tzinfo=UTC)
    items = h.service.collections(OFFICER).items
    assert [(i.loan_id, i.days_overdue, i.bucket) for i in items] == [
        (mine, 33, "31+"),
        (theirs, 2, "1-7"),
    ]


def test_portfolio_counts_and_sums_the_book(servicing_uow: Callable[[], UnitOfWork]) -> None:
    h, _, _ = two_loans(servicing_uow)
    h.clock.current = TEN_DAYS_LATE
    view = h.service.portfolio(AUDITOR)
    assert view.as_of == "2026-12-11" and view.loan_count == 2
    assert view.loans_by_status == {
        "awaiting_payout": 0,
        "payout_failed": 0,
        "active": 2,
        "repaid": 0,
    }
    [ugx] = view.currencies
    assert ugx.currency == "UGX"
    assert ugx.disbursed_total == "190000"
    assert ugx.repaid_total == "55000"
    assert ugx.outstanding_balance == "165000"
    assert ugx.overdue_amount == "55000" and ugx.overdue_count == 1
    assert [(b.bucket, b.count, b.amount) for b in ugx.buckets] == [
        ("1-7", 0, "0"),
        ("8-30", 1, "55000"),
        ("31+", 0, "0"),
    ]


def test_an_empty_book_has_an_empty_portfolio(servicing_uow: Callable[[], UnitOfWork]) -> None:
    view = Harness(uow_factory=servicing_uow).service.portfolio(OFFICER)
    assert view.loan_count == 0 and view.currencies == ()


def test_operations_reconcile_a_payment_the_provider_left_unclear(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    h.money.unreachable = True
    [loan] = h.service.list_loans(OPS, None)
    [payout] = h.service.loan_detail(OPS, loan.id).payments
    assert payout.status == "unknown" and loan.status == "awaiting_payout"
    with pytest.raises(PermissionDenied):
        h.service.reconcile_payment(OFFICER, loan.id, payout.id)
    still = h.service.reconcile_payment(OPS, loan.id, payout.id)
    assert still.payments[0].status == "unknown"  # provider still silent: nothing is resent
    h.money.unreachable = False
    after = h.service.reconcile_payment(OPS, loan.id, payout.id)
    assert after.loan.status == "active" and after.payments[0].status == "succeeded"
    assert len(h.money.payouts()) == 1
    with pytest.raises(NotFound):
        h.service.reconcile_payment(OPS, loan.id, "00000000-0000-4000-8000-00000000beef")
    with pytest.raises(NotFound):
        h.service.reconcile_payment(OPS, loan.id, "nope")


@pytest.mark.parametrize("actor", [ME, PRODUCT])
def test_borrowers_and_other_roles_cannot_read_the_book(
    servicing_uow: Callable[[], UnitOfWork], actor: Actor
) -> None:
    h, mine, _ = two_loans(servicing_uow)
    reads: list[Callable[[], object]] = [
        lambda: h.service.loan_detail(actor, mine),
        lambda: h.service.list_payments(actor),
        lambda: h.service.collections(actor),
        lambda: h.service.portfolio(actor),
        lambda: h.service.list_loans(actor, None, borrower_id=BORROWER),
    ]
    for read in reads:
        with pytest.raises(PermissionDenied):
            read()
