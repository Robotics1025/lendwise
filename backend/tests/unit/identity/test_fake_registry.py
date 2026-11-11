"""The fake national ID registry: test NINs choose the answer (ADR 0011)."""

from __future__ import annotations

from datetime import date

import pytest

from lending.identity.application.ports import RegistryQuery, RegistryUnavailable
from lending.identity.infrastructure.fake_registry import FakeNationalIdRegistry


def ask(nin: str) -> object:
    return FakeNationalIdRegistry().check(
        RegistryQuery("ref", nin, "012345678", date(1990, 5, 17), "Amina Nakato")
    )


@pytest.mark.parametrize(
    ("nin", "expected"),
    [
        ("CF90012345678A", (True, True, True)),
        ("CF90012345000A", (False, True, True)),
        ("CF90012345111A", (True, False, True)),
        ("CF90012345222A", (True, True, False)),
        ("CF90012345444A", (None, None, None)),
    ],
)
def test_test_nins_choose_the_answer(nin: str, expected: tuple[object, ...]) -> None:
    answer = ask(nin)
    assert (answer.details_match, answer.name_match, answer.card_valid) == expected  # type: ignore[attr-defined]


def test_a_test_nin_can_simulate_an_outage() -> None:
    with pytest.raises(RegistryUnavailable):
        ask("CF90012345333A")


def test_answers_carry_a_reference() -> None:
    assert ask("CF90012345678A").reference.startswith("fake-")  # type: ignore[attr-defined]
