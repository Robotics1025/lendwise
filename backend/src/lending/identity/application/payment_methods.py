"""Mobile money numbers a borrower repays from (docs/api/mvp-contract.md "Payment methods",
ADR 0015).

The SMS-proven number is always listed first as `primary`: it is the only number loans are paid
out to and cannot be removed here. Borrowers may add up to five more numbers to repay from.
Adds and removes are written to the identity audit log in the same transaction.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID, uuid4

from lending.identity.application.errors import AccountRequired
from lending.identity.application.ports import AuditEntry, UnitOfWork
from lending.identity.domain.account import Account, mask_phone
from lending.identity.domain.payment_methods import (
    PaymentMethod,
    primary_number,
)
from lending.shared.application.errors import NotFound
from lending.shared.application.ports import Clock
from lending.shared.application.security import Actor, Role
from lending.shared.domain.mobile_money import network_for
from lending.shared.domain.model import StateConflict

PRIMARY_ID = "primary"
KIND = "mobile_money"


@dataclass(frozen=True, slots=True)
class PaymentMethodView:
    """Contract type `PaymentMethod`."""

    id: str
    kind: str
    msisdn: str
    network: str | None  # "MTN" or "AIRTEL"; None only for a primary number on another network
    label: str | None
    primary: bool
    payouts: bool
    created_at: str | None

    @classmethod
    def of_primary(cls, msisdn: str) -> PaymentMethodView:
        network = network_for(msisdn)
        return cls(
            id=PRIMARY_ID,
            kind=KIND,
            msisdn=msisdn,
            network=None if network is None else network.value,
            label=None,
            primary=True,
            payouts=True,
            created_at=None,
        )

    @classmethod
    def of(cls, method: PaymentMethod) -> PaymentMethodView:
        return cls(
            id=str(method.id),
            kind=KIND,
            msisdn=method.msisdn,
            network=method.network.value,
            label=method.label,
            primary=False,
            payouts=False,
            created_at=method.created_at.isoformat(),
        )


class PaymentMethodService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        clock: Clock,
        new_id: Callable[[], UUID] = uuid4,
    ) -> None:
        self._uow_factory = uow_factory
        self._clock = clock
        self._new_id = new_id

    def my_payment_methods(self, actor: Actor) -> list[PaymentMethodView]:
        """The primary number first, then added numbers oldest first."""
        with self._uow_factory() as uow:
            account = self._borrower(uow, actor)
            added = uow.payment_methods.for_account(account.id)
        primary = primary_number(account)
        head = [] if primary is None else [PaymentMethodView.of_primary(primary)]
        return [*head, *(PaymentMethodView.of(m) for m in added)]

    def add(self, actor: Actor, *, msisdn: str, label: str | None) -> PaymentMethodView:
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = self._borrower(uow, actor)
            method = PaymentMethod.add(
                id=self._new_id(),
                account_id=account.id,
                msisdn=msisdn,
                label=label,
                primary=primary_number(account),
                existing=uow.payment_methods.for_account(account.id),
                at=now,
            )
            uow.payment_methods.add(method)
            self._audit(uow, actor, "payment_method_added", method, now)
            uow.commit()
        return PaymentMethodView.of(method)

    def remove(self, actor: Actor, method_id: str) -> None:
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = self._borrower(uow, actor)
            if method_id == PRIMARY_ID:
                raise StateConflict("your sign-in number cannot be removed")
            wanted = _uuid(method_id)
            method = next(
                (m for m in uow.payment_methods.for_account(account.id) if m.id == wanted), None
            )
            if method is None or not uow.payment_methods.remove(account.id, method.id):
                raise NotFound(f"payment method {method_id} not found")
            self._audit(uow, actor, "payment_method_removed", method, now)
            uow.commit()

    # --- Internals -------------------------------------------------------------------------

    @staticmethod
    def _borrower(uow: UnitOfWork, actor: Actor) -> Account:
        if not actor.has(Role.BORROWER):
            raise AccountRequired("payment methods are for borrower accounts")
        key = _uuid(actor.id)
        account = None if key is None else uow.accounts.get(key)
        if account is None:
            raise AccountRequired("sign in with a borrower account first")
        return account

    @staticmethod
    def _audit(
        uow: UnitOfWork, actor: Actor, action: str, method: PaymentMethod, at: datetime
    ) -> None:
        uow.audit.append(
            AuditEntry(
                occurred_at=at,
                actor_id=actor.id,
                action=action,
                account_id=method.account_id,
                detail={
                    "payment_method_id": str(method.id),
                    "number": mask_phone(method.msisdn),
                    "network": method.network.value,
                },
            )
        )


def _uuid(raw: str) -> UUID | None:
    try:
        return UUID(raw)
    except ValueError:
        return None
