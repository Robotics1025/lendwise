"""One income-source list for onboarding and loan applications (ADR 0025)."""

from __future__ import annotations

import typing

import pytest

from lending.origination.presentation.http import ApplicantRequest
from lending.shared.domain.income import (
    ACCEPTED_INCOME_SOURCES,
    IncomeSource,
    parse_income_source,
)


def test_every_identity_onboarding_value_is_an_income_source() -> None:
    # Read from identity's enum without changing it: the lists must not drift apart.
    from lending.identity.domain.account import IncomeSource as OnboardingIncomeSource

    assert {s.value for s in OnboardingIncomeSource} <= {s.value for s in IncomeSource}


def test_salaried_is_read_as_salary() -> None:
    assert parse_income_source("salaried") is IncomeSource.SALARY


def test_unknown_values_are_refused() -> None:
    with pytest.raises(ValueError, match="unknown income source"):
        parse_income_source("lottery")


def test_the_http_request_accepts_exactly_the_accepted_values() -> None:
    hint = typing.get_type_hints(ApplicantRequest)["income_source"]
    [literal, _none] = typing.get_args(hint)
    assert set(typing.get_args(literal)) == set(ACCEPTED_INCOME_SOURCES)
