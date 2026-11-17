"""The shape of a Uganda National ID (ADR 0022 decision 10).

Shared because identity (KYC) and origination (the applicant copied onto an application) must
apply the same rule. The database checks the same patterns (identity migration 0004).
"""

from __future__ import annotations

import re

# C (citizen), M or F (sex), then 12 letters or digits.
NIN = re.compile(r"C[MF][A-Z0-9]{12}")
CARD_NUMBER = re.compile(r"[0-9]{9}")
NIN_RULE = "must be 14 characters: CM or CF followed by 12 letters or digits"
NIN_GENDER_MISMATCH = (
    "The National ID number does not match the gender you chose. Check both and try again."
)

_SEX_LETTER = {"male": "M", "female": "F"}


def is_nin(value: object) -> bool:
    return isinstance(value, str) and NIN.fullmatch(value) is not None


def nin_matches_gender(nin: str, gender: str) -> bool:
    """Whether the NIN's sex letter (`CM…` / `CF…`) agrees with `male` or `female`.

    An unknown gender value is not compared (True).
    """
    letter = _SEX_LETTER.get(gender)
    return letter is None or nin[1:2] == letter
