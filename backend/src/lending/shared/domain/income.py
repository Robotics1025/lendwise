"""Where a person's income comes from: one list for onboarding and loan applications.

The values are the identity context's onboarding answers, plus `casual` (casual work), which
loan applications offered before the lists were joined. Older clients sent `salaried`; it is
still accepted and read as `salary` (ADR 0025).
"""

from __future__ import annotations

from enum import StrEnum


class IncomeSource(StrEnum):
    SALARY = "salary"
    BUSINESS = "business"
    FARMING = "farming"
    CASUAL = "casual"
    REMITTANCES = "remittances"
    PENSION = "pension"
    OTHER = "other"


# Older spellings, accepted on input and in stored data, never written back.
LEGACY_INCOME_SOURCES = {"salaried": IncomeSource.SALARY}

ACCEPTED_INCOME_SOURCES = tuple([s.value for s in IncomeSource] + list(LEGACY_INCOME_SOURCES))


def parse_income_source(raw: object) -> IncomeSource:
    """The income source named by `raw`, accepting older spellings. ValueError otherwise."""
    if isinstance(raw, IncomeSource):
        return raw
    if isinstance(raw, str):
        if raw in LEGACY_INCOME_SOURCES:
            return LEGACY_INCOME_SOURCES[raw]
        for source in IncomeSource:
            if source.value == raw:
                return source
    raise ValueError(f"unknown income source {raw!r}")
