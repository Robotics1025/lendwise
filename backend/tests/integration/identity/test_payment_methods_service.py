"""Borrower payment methods through the identity service (ADR 0015), in memory and PostgreSQL."""

from __future__ import annotations

from collections.abc import Callable
from datetime import timedelta
from uuid import UUID, uuid4

import pytest

from lending.identity.application.errors import AccountRequired
from lending.identity.application.payment_methods import PaymentMethodService
from lending.identity.application.ports import UnitOfWork
from lending.identity.domain.account import Account
from lending.identity.domain.payment_methods import (
    DuplicatePaymentMethod,
    InvalidPaymentMethod,
    TooManyPaymentMethods,
)
from lending.shared.application.errors import NotFound
from lending.shared.application.security import Actor, Role
from lending.shared.domain.mobile_money import UnsupportedNumber
from lending.shared.domain.model import StateConflict
from tests.support import FixedClock

PHONE = "+256772123456"


def borrower(uow_factory: Callable[[], UnitOfWork], clock: FixedClock, phone: str) -> Actor:
    account = Account(
        id=uuid4(),
        email=None,
        email_verified=False,
        roles=frozenset({"borrower"}),
        created_at=clock.now(),
        login_phone=phone,
    )
    with uow_factory() as uow:
        uow.accounts.add(account)
        uow.commit()
    return Actor(str(account.id), frozenset({Role.BORROWER}))


@pytest.fixture
def service(identity_uow: Callable[[], UnitOfWork], clock: FixedClock) -> PaymentMethodService:
    return PaymentMethodService(uow_factory=identity_uow, clock=clock)


@pytest.fixture
def me(identity_uow: Callable[[], UnitOfWork], clock: FixedClock) -> Actor:
    return borrower(identity_uow, clock, PHONE)


def test_the_sign_in_number_is_always_listed_first(
    service: PaymentMethodService, me: Actor
) -> None:
    [primary] = service.my_payment_methods(me)
    assert primary.id == "primary" and primary.msisdn == PHONE
    assert primary.network == "MTN" and primary.primary and primary.payouts
    assert primary.created_at is None and primary.kind == "mobile_money"


def test_added_numbers_follow_oldest_first_and_never_take_payouts(
    service: PaymentMethodService, me: Actor, clock: FixedClock
) -> None:
    first = service.add(me, msisdn="0701000123", label="Mum")
    clock.current += timedelta(minutes=1)
    second = service.add(me, msisdn="256782000123", label=None)
    assert first.msisdn == "+256701000123" and first.network == "AIRTEL"
    assert first.label == "Mum" and not first.primary and not first.payouts
    assert first.created_at is not None
    assert [m.id for m in service.my_payment_methods(me)] == ["primary", first.id, second.id]


def test_refused_numbers_and_labels(service: PaymentMethodService, me: Actor) -> None:
    with pytest.raises(UnsupportedNumber, match="only MTN and Airtel"):
        service.add(me, msisdn="0712000123", label=None)
    with pytest.raises(DuplicatePaymentMethod):
        service.add(me, msisdn="0772123456", label=None)
    service.add(me, msisdn="0782000123", label=None)
    with pytest.raises(DuplicatePaymentMethod):
        service.add(me, msisdn="+256782000123", label=None)
    with pytest.raises(InvalidPaymentMethod):
        service.add(me, msisdn="0782000124", label="x" * 41)


def test_at_most_five_added_numbers(service: PaymentMethodService, me: Actor) -> None:
    for n in range(5):
        service.add(me, msisdn=f"078200012{n}", label=None)
    with pytest.raises(TooManyPaymentMethods):
        service.add(me, msisdn="0782000129", label=None)
    assert len(service.my_payment_methods(me)) == 6


def test_removing_a_number(
    service: PaymentMethodService,
    me: Actor,
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
) -> None:
    added = service.add(me, msisdn="0782000123", label=None)
    other = borrower(identity_uow, clock, "+256701999888")
    with pytest.raises(NotFound):
        service.remove(other, added.id)
    with pytest.raises(StateConflict):
        service.remove(me, "primary")
    with pytest.raises(NotFound):
        service.remove(me, "not-an-id")
    service.remove(me, added.id)
    assert [m.id for m in service.my_payment_methods(me)] == ["primary"]
    with pytest.raises(NotFound):
        service.remove(me, added.id)
    # The number can be added again once removed.
    service.add(me, msisdn="0782000123", label=None)


def test_each_borrower_sees_only_their_numbers(
    service: PaymentMethodService,
    me: Actor,
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
) -> None:
    service.add(me, msisdn="0782000123", label=None)
    other = borrower(identity_uow, clock, "+256701999888")
    assert [m.msisdn for m in service.my_payment_methods(other)] == ["+256701999888"]
    # Another borrower may add the same number: each approves their own collections.
    service.add(other, msisdn="0782000123", label=None)


def test_adds_and_removes_are_audited(
    service: PaymentMethodService, me: Actor, identity_uow: Callable[[], UnitOfWork]
) -> None:
    added = service.add(me, msisdn="0782000123", label=None)
    service.remove(me, added.id)
    with identity_uow() as uow:
        entries = uow.audit.for_account(UUID(me.id))
    assert [e.action for e in entries] == ["payment_method_added", "payment_method_removed"]
    assert all(e.actor_id == me.id for e in entries)
    assert entries[0].detail == {
        "payment_method_id": added.id,
        "number": "0782•••123",
        "network": "MTN",
    }


def test_staff_and_unknown_accounts_have_no_payment_methods(service: PaymentMethodService) -> None:
    staff = Actor("ops-1", frozenset({Role.OPERATIONS}))
    with pytest.raises(AccountRequired):
        service.my_payment_methods(staff)
    with pytest.raises(AccountRequired):
        service.add(staff, msisdn="0782000123", label=None)
    ghost = Actor(str(uuid4()), frozenset({Role.BORROWER}))
    with pytest.raises(AccountRequired):
        service.my_payment_methods(ghost)
