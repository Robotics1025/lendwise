"""Shared fixtures for credit tests. Every level amount is a TEST FIXTURE, not lending policy."""

from __future__ import annotations

from lending.credit.application.commands import LevelInput, PolicyTermsInput
from lending.credit.domain.policy import LimitLevel, LimitPolicyTerms
from lending.shared.domain.money import Money

# The draft seed ladder from the contract (placeholder, needs client approval).
SEED_LEVELS = ("100000", "200000", "400000", "700000", "1000000", "2000000")


def ugx(amount: str | int) -> Money:
    return Money.of(amount, "UGX")


def ladder(
    amounts: tuple[str, ...] = SEED_LEVELS, start_level: int = 1, default_after_days: int = 30
) -> LimitPolicyTerms:
    return LimitPolicyTerms(
        levels=tuple(LimitLevel(i, ugx(a)) for i, a in enumerate(amounts, start=1)),
        start_level=start_level,
        default_after_days=default_after_days,
    )


def terms_input(
    amounts: tuple[str, ...] = SEED_LEVELS,
    start_level: int = 1,
    default_after_days: int = 30,
    rate: str = "2.5",
    fee: str = "0",
    min_amount: str = "50000",
) -> PolicyTermsInput:
    """Priced levels (ADR 0032): every level at `rate` % a month and `fee` %."""
    return PolicyTermsInput(
        levels=tuple(LevelInput(i, a, rate, fee) for i, a in enumerate(amounts, start=1)),
        start_level=start_level,
        default_after_days=default_after_days,
        min_amount=min_amount,
    )
