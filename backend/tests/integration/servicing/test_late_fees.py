"""Late fees (ADR 0033): a share of each missed weekly payment, charged once when it is missed.

Runs on the in-memory store and on PostgreSQL. Amounts are TEST FIXTURES, not lending policy.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from lending.servicing.application.ports import UnitOfWork
from lending.shared.application.security import Actor, Role
from tests.servicing_support import BORROWER, Harness, offer

ME = Actor(BORROWER, frozenset({Role.BORROWER}))
OPS = Actor("ops-1", frozenset({Role.OPERATIONS}))
# The first weekly payment (55,000) fell due on 2026-12-01; this is the next morning in Kampala.
DAY_AFTER = datetime(2026, 12, 2, 6, 0, tzinfo=UTC)


def late_loan(uow: Callable[[], UnitOfWork], pct: str | None = "2") -> tuple[Harness, str]:
    h = Harness(uow_factory=uow, late_fee_percent=pct)
    accepted = offer()
    h.offers.items.append(accepted)
    h.service.list_loans(OPS, None, borrower_id=BORROWER)  # opens the loan
    return h, accepted.application_id


def test_a_missed_payment_is_charged_two_percent_once(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan_id = late_loan(servicing_uow)
    assert h.service.charge_late_fees() == 0  # nothing is late yet
    h.clock.current = DAY_AFTER
    assert h.service.charge_late_fees() == 1
    assert h.service.charge_late_fees() == 0  # once per missed payment, not daily
    h.clock.current += timedelta(days=5)
    assert h.service.charge_late_fees() == 0
    detail = h.service.loan_detail(OPS, loan_id)
    # 2% of 55,000 = 1,100.
    assert (detail.loan.late_fees, detail.loan.late_fee_percent) == ("1100", "2")
    assert detail.loan.balance == "111100"
    assert detail.loan.amount_overdue == "56100"
    [entry] = [e for e in detail.journal if e.memo.startswith("Late fee")]
    debits = sum(int(line.debit) for line in entry.lines)
    assert debits == sum(int(line.credit) for line in entry.lines) == 1100


def test_paying_covers_the_fee_first_and_then_the_week(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan_id = late_loan(servicing_uow)
    h.clock.current = DAY_AFTER
    h.service.charge_late_fees()
    h.service.repay(ME, loan_id, "56100", "key-00000031")
    view = h.service.loan_detail(OPS, loan_id).loan
    assert (view.days_overdue, view.amount_overdue, view.balance) == (0, "0", "55000")
    assert [i.status for i in view.instalments] == ["paid", "due"]


def test_a_paid_week_and_a_loan_without_a_late_fee_are_never_charged(
    servicing_uow: Callable[[], UnitOfWork],
) -> None:
    h, loan_id = late_loan(servicing_uow)
    h.service.repay(ME, loan_id, "55000", "key-00000032")
    h.clock.current = DAY_AFTER
    assert h.service.charge_late_fees() == 0
    none, _ = late_loan(servicing_uow, pct=None)
    none.clock.current = DAY_AFTER
    assert none.service.charge_late_fees() == 0
