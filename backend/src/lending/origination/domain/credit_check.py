"""A credit bureau check made for a loan application (ADR 0030).

What the bureau said about the applicant when the application came in: one or more scores
(GnuGrid gives a CRB score from lenders' records and an MNO score from mobile money use), or that
it has no file on the person, or that it could not be reached. It informs staff; it decides
nothing on its own (credit decisions come only from approved policies, AGENTS.md).

Standard library only.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from lending.shared.domain.model import DomainError


class CheckStatus(StrEnum):
    SCORED = "scored"  # at least one score came back
    NO_FILE = "no_file"  # the bureau answered but has nothing on this person
    UNAVAILABLE = "unavailable"  # no usable answer (outage, keys, subscription); retry later


@dataclass(frozen=True, slots=True)
class BureauScore:
    source: str  # "CRB" or "MNO"
    score: Decimal | None
    band: str | None = None
    rating: str | None = None
    default_probability_percent: Decimal | None = None
    period: str | None = None  # YYYY-MM the score is for
    no_file: bool = False
    note: str | None = None

    def __post_init__(self) -> None:
        if not self.source:
            raise DomainError("a bureau score needs its source")


@dataclass(frozen=True, slots=True)
class CreditCheck:
    application_id: UUID
    checked_at: datetime
    status: CheckStatus
    provider: str
    reference: str | None = None
    scores: tuple[BureauScore, ...] = ()
    open_loans: int | None = None
    worst_days_in_arrears: int | None = None
    note: str | None = None

    def __post_init__(self) -> None:
        if self.checked_at.tzinfo is None:
            raise DomainError("checked_at must be timezone-aware")
        if self.status is CheckStatus.SCORED and not any(s.score is not None for s in self.scores):
            raise DomainError("a scored check needs at least one score")

    @classmethod
    def from_scores(
        cls,
        *,
        application_id: UUID,
        checked_at: datetime,
        provider: str,
        reference: str | None,
        scores: tuple[BureauScore, ...],
        open_loans: int | None = None,
        worst_days_in_arrears: int | None = None,
    ) -> CreditCheck:
        """Scored when any score came back; no file when every part says the bureau has none."""
        if any(s.score is not None for s in scores):
            status = CheckStatus.SCORED
        elif scores and all(s.no_file for s in scores):
            status = CheckStatus.NO_FILE
        else:
            notes = "; ".join(s.note for s in scores if s.note) or "no score returned"
            return cls(
                application_id,
                checked_at,
                CheckStatus.UNAVAILABLE,
                provider,
                reference,
                scores,
                note=notes,
            )
        return cls(
            application_id,
            checked_at,
            status,
            provider,
            reference,
            scores,
            open_loans,
            worst_days_in_arrears,
        )

    @classmethod
    def unavailable(
        cls, *, application_id: UUID, checked_at: datetime, provider: str, note: str
    ) -> CreditCheck:
        return cls(application_id, checked_at, CheckStatus.UNAVAILABLE, provider, note=note[:300])
