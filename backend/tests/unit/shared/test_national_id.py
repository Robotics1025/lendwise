"""One NIN rule for identity and origination (ADR 0022)."""

from __future__ import annotations

import pytest

from lending.shared.domain.national_id import is_nin, nin_matches_gender


@pytest.mark.parametrize("nin", ["CM90012345678A", "CF00000000000B"])
def test_accepts_citizen_nins(nin: str) -> None:
    assert is_nin(nin)


@pytest.mark.parametrize("nin", ["CA90012345678A", "XM90012345678A", "cm90012345678a", "CM9", 5])
def test_rejects_other_shapes(nin: object) -> None:
    assert not is_nin(nin)


def test_sex_letter_must_match_gender() -> None:
    assert nin_matches_gender("CM90012345678A", "male")
    assert nin_matches_gender("CF90012345678A", "female")
    assert not nin_matches_gender("CM90012345678A", "female")
    assert not nin_matches_gender("CF90012345678A", "male")
    assert nin_matches_gender("CF90012345678A", "unknown")
