from decimal import Decimal

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lending.shared.domain.money import CurrencyMismatch, InvalidMoney, Money


def test_rejects_float() -> None:
    with pytest.raises(InvalidMoney):
        Money.of(1000.0, "UGX")  # type: ignore[arg-type]


def test_rejects_float_in_constructor() -> None:
    with pytest.raises(InvalidMoney):
        Money(1000.0, "UGX")  # type: ignore[arg-type]


def test_rejects_bool() -> None:
    with pytest.raises(InvalidMoney):
        Money.of(True, "UGX")


@pytest.mark.parametrize("raw", ["abc", "NaN", "Infinity", ""])
def test_rejects_non_finite_or_garbage(raw: str) -> None:
    with pytest.raises(InvalidMoney):
        Money.of(raw, "UGX")


def test_ugx_has_no_minor_units() -> None:
    with pytest.raises(InvalidMoney):
        Money.of("1000.50", "UGX")
    assert Money.of("1000.00", "UGX") == Money.of("1000", "UGX")


def test_usd_allows_cents_but_not_more() -> None:
    assert Money.of("10.25", "USD").amount == Decimal("10.25")
    with pytest.raises(InvalidMoney):
        Money.of("10.255", "USD")


def test_rejects_unknown_currency() -> None:
    with pytest.raises(InvalidMoney):
        Money.of("1", "XYZ")


def test_cross_currency_arithmetic_and_comparison_raise() -> None:
    ugx, usd = Money.of("1", "UGX"), Money.of("1", "USD")
    with pytest.raises(CurrencyMismatch):
        _ = ugx + usd
    with pytest.raises(CurrencyMismatch):
        _ = ugx < usd


@given(st.integers(-(10**15), 10**15), st.integers(-(10**15), 10**15))
def test_addition_is_exact(a: int, b: int) -> None:
    total = Money.of(a, "UGX") + Money.of(b, "UGX")
    assert total == Money.of(a + b, "UGX")
    assert total - Money.of(b, "UGX") == Money.of(a, "UGX")
