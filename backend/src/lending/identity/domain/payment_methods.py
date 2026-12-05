"""Mobile money numbers a borrower repays from (ADR 0015).

The borrower's SMS-proven number is always their primary payment method and the only number a
loan is paid out to. Added numbers are for repaying only: whoever holds an added number approves
each collection with their own PIN, so adding one cannot take money from anyone.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from lending.identity.domain.account import Account
from lending.shared.domain.mobile_money import (
    MobileNetwork,
    network_for,
    normalise_mobile_money_number,
)
from lending.shared.domain.model import DomainError, StateConflict, require_utc

MAX_ADDED_NUMBERS = 5
LABEL_MAX_LENGTH = 40


class InvalidPaymentMethod(DomainError):
    pass


class DuplicatePaymentMethod(StateConflict):
    pass


class TooManyPaymentMethods(StateConflict):
    pass


def check_label(raw: str | None) -> str | None:
    """A short name for the number; blank means none."""
    if raw is None:
        return None
    label = " ".join(raw.split()) if isinstance(raw, str) else ""
    if len(label) > LABEL_MAX_LENGTH:
        raise InvalidPaymentMethod(f"label must be at most {LABEL_MAX_LENGTH} characters")
    return label or None


def primary_number(account: Account) -> str | None:
    """The number loans are paid out to: the sign-in phone, else the onboarding number."""
    if account.login_phone is not None:
        return account.login_phone
    onboarding_number = account.mobile_money_number
    return None if onboarding_number is None else f"+{onboarding_number}"


@dataclass(frozen=True, slots=True)
class PaymentMethod:
    """A mobile money number the borrower added to repay from."""

    id: UUID
    account_id: UUID
    msisdn: str  # +256XXXXXXXXX
    network: MobileNetwork
    label: str | None
    created_at: datetime

    def __post_init__(self) -> None:
        if normalise_mobile_money_number(self.msisdn) != self.msisdn:
            raise InvalidPaymentMethod("a stored number is written +256XXXXXXXXX")
        if network_for(self.msisdn) is not self.network:
            raise InvalidPaymentMethod("the network does not match the number")
        if check_label(self.label) != self.label:
            raise InvalidPaymentMethod("the label is not in its stored form")
        object.__setattr__(self, "created_at", require_utc(self.created_at, "created_at"))

    @classmethod
    def add(
        cls,
        *,
        id: UUID,
        account_id: UUID,
        msisdn: str,
        label: str | None,
        primary: str | None,
        existing: Sequence[PaymentMethod],
        at: datetime,
    ) -> PaymentMethod:
        number = normalise_mobile_money_number(msisdn)
        network = network_for(number)
        if network is None:  # pragma: no cover - the normaliser already refused it
            raise InvalidPaymentMethod("unsupported number")
        if number == primary or any(m.msisdn == number for m in existing):
            raise DuplicatePaymentMethod("this number is already one of your payment methods")
        if len(existing) >= MAX_ADDED_NUMBERS:
            raise TooManyPaymentMethods(
                f"you can add at most {MAX_ADDED_NUMBERS} numbers; remove one first"
            )
        return cls(id, account_id, number, network, check_label(label), at)
