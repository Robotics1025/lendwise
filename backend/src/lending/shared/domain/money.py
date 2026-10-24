"""Money: a Decimal amount with an explicit ISO 4217 currency. See ADR 0002."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, InvalidOperation

from lending.shared.domain.model import DomainError

# ISO 4217 minor units. Adding a currency is a reviewed change.
MINOR_UNITS: dict[str, int] = {"UGX": 0, "KES": 2, "USD": 2}


class InvalidMoney(DomainError):
    pass


class CurrencyMismatch(DomainError):
    pass


@dataclass(frozen=True, slots=True)
class Money:
    amount: Decimal
    currency: str

    def __post_init__(self) -> None:
        if not isinstance(self.amount, Decimal):
            raise InvalidMoney("amount must be a Decimal")
        if not self.amount.is_finite():
            raise InvalidMoney("amount must be finite")
        if self.currency not in MINOR_UNITS:
            raise InvalidMoney(f"unsupported currency {self.currency!r}")
        step = Decimal(1).scaleb(-MINOR_UNITS[self.currency])
        canonical = self.amount.quantize(step)
        if self.amount != canonical:
            raise InvalidMoney(
                f"{self.currency} allows {MINOR_UNITS[self.currency]} decimal places, "
                f"got {self.amount}"
            )
        # Store at the currency's exact scale so "1000.00" UGX and "1000" UGX render identically.
        object.__setattr__(self, "amount", canonical)

    @classmethod
    def of(cls, amount: str | int | Decimal, currency: str) -> Money:
        if isinstance(amount, bool) or not isinstance(amount, str | int | Decimal):
            raise InvalidMoney(
                "amount must be a decimal string, int or Decimal; floats are rejected"
            )
        try:
            value = Decimal(amount)
        except InvalidOperation as exc:
            raise InvalidMoney(f"invalid amount {amount!r}") from exc
        return cls(value, currency)

    def _same_currency(self, other: Money) -> None:
        if self.currency != other.currency:
            raise CurrencyMismatch(f"{self.currency} vs {other.currency}")

    def __add__(self, other: Money) -> Money:
        self._same_currency(other)
        return Money(self.amount + other.amount, self.currency)

    def __sub__(self, other: Money) -> Money:
        self._same_currency(other)
        return Money(self.amount - other.amount, self.currency)

    def __lt__(self, other: Money) -> bool:
        self._same_currency(other)
        return self.amount < other.amount

    def __le__(self, other: Money) -> bool:
        self._same_currency(other)
        return self.amount <= other.amount

    def __gt__(self, other: Money) -> bool:
        self._same_currency(other)
        return self.amount > other.amount

    def __ge__(self, other: Money) -> bool:
        self._same_currency(other)
        return self.amount >= other.amount

    def is_positive(self) -> bool:
        return self.amount > 0

    def __str__(self) -> str:
        return f"{self.amount:f} {self.currency}"
