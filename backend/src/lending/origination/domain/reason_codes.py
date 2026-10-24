"""Reason-code catalogue: why an application was approved or rejected (spec §11a.6).

The catalogue is policy and lives in `backend/config/reason-codes.json`; it is a DRAFT until the
client approves it. `label` is internal; `borrower_text` is the only wording a borrower sees.
"""

from __future__ import annotations

import json
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from lending.origination.domain.product_terms import InvalidApplication
from lending.shared.domain.model import DomainError

OUTCOMES = ("approve", "reject")
MAX_CODES = 4


def check_code_count(codes: Sequence[str]) -> tuple[str, ...]:
    checked = tuple(codes)
    if not 1 <= len(checked) <= MAX_CODES or len(set(checked)) != len(checked):
        raise InvalidApplication(f"reason codes must be 1 to {MAX_CODES} distinct codes")
    return checked


@dataclass(frozen=True, slots=True)
class ReasonCode:
    code: str
    label: str
    borrower_text: str
    outcome: str  # "approve" or "reject"

    def __post_init__(self) -> None:
        if not self.code or not self.label or not self.borrower_text:
            raise DomainError("reason code, label and borrower text are required")
        if self.outcome not in OUTCOMES:
            raise DomainError(f"reason code {self.code} has unknown outcome {self.outcome!r}")


@dataclass(frozen=True, slots=True)
class ReasonCodeCatalog:
    status: str
    codes: tuple[ReasonCode, ...]

    def __post_init__(self) -> None:
        if len({c.code for c in self.codes}) != len(self.codes):
            raise DomainError("reason codes must be unique")

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> ReasonCodeCatalog:
        return cls(
            status=str(data["status"]),
            codes=tuple(
                ReasonCode(
                    code=row["code"],
                    label=row["label"],
                    borrower_text=row["borrower_text"],
                    outcome=row["outcome"],
                )
                for row in data["codes"]
            ),
        )

    @classmethod
    def load(cls, path: Path) -> ReasonCodeCatalog:
        return cls.from_dict(json.loads(path.read_text(encoding="utf-8")))

    def check(self, outcome: str, codes: Sequence[str]) -> tuple[str, ...]:
        """Reject unknown codes, codes for the other outcome, zero codes or more than four."""
        checked = check_code_count(codes)
        by_code = {c.code: c for c in self.codes}
        for code in checked:
            known = by_code.get(code)
            if known is None:
                raise InvalidApplication(f"unknown reason code {code!r}")
            if known.outcome != outcome:
                raise InvalidApplication(
                    f"reason code {code} is for outcome {known.outcome!r}, not {outcome!r}"
                )
        return checked
