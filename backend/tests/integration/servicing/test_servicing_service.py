"""Servicing use cases with the fake provider (ADR 0004, ADR 0010). Amounts are fixtures."""

from __future__ import annotations

from collections.abc import Callable

import pytest

from lending.servicing.application.ports import UnitOfWork
from lending.servicing.domain.loan import AttemptStatus
from lending.shared.application.errors import (
    IdempotencyConflict,
    InvalidRequest,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.security import Actor, Role
from tests.servicing_support import BORROWER, PHONE, Harness, offer

ME = Actor(BORROWER, frozenset({Role.BORROWER}))
OTHER = Actor("00000000-0000-4000-8000-000000000002", frozenset({Role.BORROWER}))
OPS = Actor("ops-1", frozenset({Role.ADMIN}))
OFFICER = Actor("officer-1", frozenset({Role.ADMIN}))
AUDITOR = Actor("auditor-1", frozenset({Role.AUDITOR}))


def test_an_accepted_offer_becomes_a_paid_out_active_loan(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    assert loan.status == "active" and loan.payout_status == "succeeded"
    assert loan.balance == "110000" and loan.pay_to == PHONE
    assert h.money.payouts() == [(PHONE, h.money.payouts()[0][1])]
    assert h.money.payouts()[0][1].amount == 95000


def test_a_loan_opens_once_however_often_it_is_read(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    h.service.my_loans(ME)
    h.service.my_loans(ME)
    h.service.run_due_work()
    assert len(h.service.my_loans(ME)) == 1 and len(h.money.payouts()) == 1


def test_payouts_switched_off_hold_every_loan_and_staff_cannot_force_them(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h = Harness(payouts_enabled=False, uow_factory=servicing_uow)
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    assert loan.status == "awaiting_payout" and loan.payout_status == "held"
    assert h.money.requests == {}
    with pytest.raises(InvalidRequest):
        h.service.release_payout(OPS, loan.id)


def test_a_provider_timeout_is_unknown_and_reconciled_not_resent(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    h.money.unreachable = True
    [loan] = h.service.my_loans(ME)
    assert loan.status == "awaiting_payout"
    h.money.unreachable = False
    h.service.run_due_work()
    [loan] = h.service.my_loans(ME)
    assert loan.status == "active" and len(h.money.payouts()) == 1


def test_a_failed_payout_is_retried_only_by_admins(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h = Harness(uow_factory=servicing_uow)
    h.money.failing.add(PHONE)
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    assert loan.status == "payout_failed"
    with pytest.raises(PermissionDenied):
        h.service.release_payout(AUDITOR, loan.id)
    h.money.failing.clear()
    assert h.service.release_payout(OPS, loan.id).status == "active"


def test_no_number_no_loan_yet(servicing_uow: Callable[[], UnitOfWork]) -> None:
    h = Harness(uow_factory=servicing_uow)
    h.numbers.numbers.clear()
    h.offers.items.append(offer())
    assert h.service.my_loans(ME) == []


def test_repaying_in_full_closes_the_loan_and_tells_credit(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    after = h.service.repay(ME, loan.id, "110000", "key-00000001")
    assert after.status == "repaid" and after.balance == "0"
    assert h.outcomes.closed == [(loan.id, BORROWER, "repaid_on_time")]


def test_a_repayment_key_replays_without_charging_twice(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    h.service.repay(ME, loan.id, "10000", "key-00000001")
    again = h.service.repay(ME, loan.id, "10000", "key-00000001")
    assert again.paid == "10000"
    collections = [r for r in h.money.requests.values() if r[0] == "collection"]
    assert len(collections) == 1
    with pytest.raises(IdempotencyConflict):
        h.service.repay(ME, loan.id, "20000", "key-00000001")


def test_borrowers_see_only_their_own_loans(servicing_uow: Callable[[], UnitOfWork]) -> None:
    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    with pytest.raises(NotFound):
        h.service.my_loan(OTHER, loan.id)
    with pytest.raises(NotFound):
        h.service.repay(OTHER, loan.id, "1000", "key-00000002")
    assert h.service.my_loans(OTHER) == []


def test_only_staff_list_loans_and_borrowers_cannot(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    assert len(h.service.list_loans(OFFICER, None)) == 1
    with pytest.raises(PermissionDenied):
        h.service.list_loans(ME, None)
    with pytest.raises(PermissionDenied):
        h.service.my_loans(OFFICER)


def test_unknown_attempt_status_from_the_provider_is_kept_until_clear(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    h.money.unreachable = True
    after = h.service.repay(ME, loan.id, "1000", "key-00000003")
    [payment] = [p for p in after.payments if p.kind == "repayment"]
    assert payment.status == AttemptStatus.UNKNOWN.value and after.paid == "0"


def test_due_facts_contract_lists_the_next_unpaid_instalment(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    from datetime import date

    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    [facts] = h.service.due_facts(date(2026, 11, 28))
    assert (facts.loan_id, facts.borrower_id, facts.instalment_number) == (loan.id, BORROWER, 1)
    assert (facts.due_date, facts.amount_due, facts.days_overdue) == ("2026-12-01", "55000", 0)
    [late] = h.service.due_facts(date(2026, 12, 4))
    assert late.days_overdue == 3


def test_overdue_days_count_kampala_dates_between_midnight_and_three(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    from datetime import UTC, datetime

    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    h.service.my_loans(ME)
    # 01:30 on 2 December in Kampala is still 1 December in UTC; the first instalment
    # (due 1 December) is one day overdue in Kampala.
    h.clock.current = datetime(2026, 12, 1, 22, 30, tzinfo=UTC)
    [loan] = h.service.my_loans(ME)
    assert loan.days_overdue == 1 and loan.amount_overdue == "55000"
    assert loan.instalments[0].status == "overdue"
    [staff_view] = h.service.list_loans(OFFICER, "active")
    assert staff_view.days_overdue == 1


def test_a_full_repayment_after_midnight_in_kampala_on_the_last_due_date_is_late(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    from datetime import UTC, datetime

    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    # The last instalment is due 1 January 2027. 00:30 on 2 January in Kampala is still
    # 1 January in UTC, but the borrower paid a day late.
    h.clock.current = datetime(2027, 1, 1, 21, 30, tzinfo=UTC)
    h.service.repay(ME, loan.id, "110000", "key-00000099")
    assert h.outcomes.closed == [(loan.id, BORROWER, "repaid_late")]


def test_a_tiny_part_repayment_is_refused_with_the_minimum(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    from lending.servicing.application.errors import RepaymentTooSmall

    h = Harness(uow_factory=servicing_uow)
    h.offers.items.append(offer())
    [loan] = h.service.my_loans(ME)
    with pytest.raises(RepaymentTooSmall) as raised:
        h.service.repay(ME, loan.id, "100", "key-00000200")
    assert raised.value.status_code == 422
    assert raised.value.extra() == {"minimum": "500"}
    assert all(kind != "repayment" for kind, _, _ in h.money.requests.values())
    assert h.service.my_loan(ME, loan.id).payments[-1].kind == "payout"
