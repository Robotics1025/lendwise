"""Turning a national ID registry answer into an identity decision (ADR 0011)."""

from __future__ import annotations

import pytest

from lending.identity.domain.registry_review import (
    RegistryAnswer,
    ReviewMode,
    automatic_decision,
)

MATCH = RegistryAnswer(details_match=True, name_match=True, card_valid=True)


def test_a_full_match_on_a_valid_card_is_verified() -> None:
    assert automatic_decision(MATCH, ReviewMode.VERIFY_ONLY) == ("verify", "ID_OK")


@pytest.mark.parametrize(
    ("answer", "code"),
    [
        (
            RegistryAnswer(details_match=True, name_match=True, card_valid=False),
            "ID_EXPIRED_OR_INVALID",
        ),
        (
            RegistryAnswer(details_match=False, name_match=True, card_valid=True),
            "ID_DETAILS_MISMATCH",
        ),
        (RegistryAnswer(details_match=True, name_match=False, card_valid=True), "NAME_MISMATCH"),
    ],
)
def test_clear_problems_reject_only_when_rejections_are_allowed(
    answer: RegistryAnswer, code: str
) -> None:
    assert automatic_decision(answer, ReviewMode.VERIFY_AND_REJECT) == ("reject", code)
    assert automatic_decision(answer, ReviewMode.VERIFY_ONLY) is None


def test_the_card_problem_wins_over_other_problems() -> None:
    answer = RegistryAnswer(details_match=False, name_match=False, card_valid=False)
    assert automatic_decision(answer, ReviewMode.VERIFY_AND_REJECT) == (
        "reject",
        "ID_EXPIRED_OR_INVALID",
    )


@pytest.mark.parametrize(
    "answer",
    [
        RegistryAnswer(details_match=None, name_match=True, card_valid=True),
        RegistryAnswer(details_match=True, name_match=None, card_valid=True),
        RegistryAnswer(details_match=True, name_match=True, card_valid=None),
    ],
)
def test_an_unclear_answer_goes_to_staff(answer: RegistryAnswer) -> None:
    assert automatic_decision(answer, ReviewMode.VERIFY_AND_REJECT) is None


def test_off_decides_nothing() -> None:
    assert automatic_decision(MATCH, ReviewMode.OFF) is None
