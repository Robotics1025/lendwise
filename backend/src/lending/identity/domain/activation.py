"""Activation follow-up: staff reach out to borrowers who signed up but never asked for a loan.

The outcome of each contact is recorded so every staff member sees the same status. It is a note
about outreach, not a credit decision, and it never changes the borrower's account.
"""

from __future__ import annotations

from enum import StrEnum

FOLLOW_UP_ACTION = "activation.follow_up"


class FollowUpOutcome(StrEnum):
    CONTACTED = "contacted"
    NO_ANSWER = "no_answer"
    NEEDS_HELP = "needs_help"
    DECLINED = "declined"


def parse_outcome(raw: str) -> FollowUpOutcome | None:
    """The outcome named by `raw`, or None when it is not one staff can record."""
    try:
        return FollowUpOutcome(raw)
    except ValueError:
        return None
