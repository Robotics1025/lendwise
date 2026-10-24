"""Reason codes for identity review decisions (`config/identity_reason_codes.json`).

The catalogue is policy and a DRAFT until the client approves it. `label` is internal;
`borrower_text` is the only wording a borrower ever sees (never the reviewer's note).
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from lending.identity.domain.verification import InvalidIdentity, ReviewOutcome
from lending.shared.domain.model import DomainError


@dataclass(frozen=True, slots=True)
class ReviewCode:
    code: str
    label: str
    borrower_text: str
    outcome: ReviewOutcome

    def __post_init__(self) -> None:
        if not self.code or not self.label or not self.borrower_text:
            raise DomainError("reason code, label and borrower text are required")
        try:
            object.__setattr__(self, "outcome", ReviewOutcome(self.outcome))
        except ValueError:
            raise DomainError(f"reason code {self.code} has unknown outcome") from None


@dataclass(frozen=True, slots=True)
class ReviewCodeCatalog:
    status: str
    codes: tuple[ReviewCode, ...]

    def __post_init__(self) -> None:
        if len({c.code for c in self.codes}) != len(self.codes):
            raise DomainError("identity reason codes must be unique")
        for outcome in ReviewOutcome:
            if not any(c.outcome is outcome for c in self.codes):
                raise DomainError(f"no identity reason code for outcome {outcome.value}")

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> ReviewCodeCatalog:
        return cls(
            status=str(data["status"]),
            codes=tuple(
                ReviewCode(
                    code=row["code"],
                    label=row["label"],
                    borrower_text=row["borrower_text"],
                    outcome=row["outcome"],
                )
                for row in data["codes"]
            ),
        )

    def get(self, code: str) -> ReviewCode | None:
        return next((c for c in self.codes if c.code == code), None)

    def check(self, outcome: ReviewOutcome, code: str) -> ReviewCode:
        known = self.get(code)
        if known is None:
            raise InvalidIdentity(f"unknown reason code {code!r}")
        if known.outcome is not outcome:
            raise InvalidIdentity(
                f"reason code {code} is for outcome {known.outcome.value!r}, not {outcome.value!r}"
            )
        return known
