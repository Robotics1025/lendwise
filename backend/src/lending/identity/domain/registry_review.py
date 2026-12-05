"""Automatic identity review from a national ID registry answer (ADR 0011).

The registry (NIRA, through a provider such as ioTec Verify) says whether the NIN, card number
and date of birth belong together, whether the name matches, and whether the card is valid. Each
answer may be unknown (None). This module turns that answer into a decision:

- Everything confirmed: verify (`ID_OK`).
- A clear problem: reject with the matching reason code, but only in `VERIFY_AND_REJECT` mode.
  In `VERIFY_ONLY` mode a problem goes to staff, so no borrower is turned away by a machine
  until a human has approved automatic rejections.
- Anything unknown: staff decide.

Pure and standard-library only, so the rule is tested without any provider.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum


class ReviewMode(StrEnum):
    OFF = "off"
    VERIFY_ONLY = "verify_only"
    VERIFY_AND_REJECT = "verify_and_reject"


@dataclass(frozen=True, slots=True)
class RegistryAnswer:
    details_match: bool | None  # NIN, card number and date of birth belong together
    name_match: bool | None
    card_valid: bool | None
    reference: str | None = None  # the provider's request id, kept for the audit note


def automatic_decision(answer: RegistryAnswer, mode: ReviewMode) -> tuple[str, str] | None:
    """`(outcome, reason_code)` to record, or None to leave the identity for staff."""
    if mode is ReviewMode.OFF:
        return None
    problems = (
        (answer.card_valid, "ID_EXPIRED_OR_INVALID"),
        (answer.details_match, "ID_DETAILS_MISMATCH"),
        (answer.name_match, "NAME_MISMATCH"),
    )
    for confirmed, code in problems:
        if confirmed is False:
            return ("reject", code) if mode is ReviewMode.VERIFY_AND_REJECT else None
    if all(confirmed is True for confirmed, _ in problems):
        return ("verify", "ID_OK")
    return None
