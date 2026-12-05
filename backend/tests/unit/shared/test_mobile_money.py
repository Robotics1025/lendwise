"""Uganda mobile money numbers: the forms people type and the networks LendWise serves."""

from __future__ import annotations

import pytest

from lending.shared.domain.mobile_money import (
    MobileNetwork,
    UnsupportedNumber,
    network_for,
    normalise_mobile_money_number,
)
from lending.shared.domain.model import DomainError


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("0772123456", "+256772123456"),
        ("256772123456", "+256772123456"),
        ("+256772123456", "+256772123456"),
        (" 0701 000-123 ", "+256701000123"),
        ("0392000123", "+256392000123"),
    ],
)
def test_typed_forms_become_international(raw: str, expected: str) -> None:
    assert normalise_mobile_money_number(raw) == expected


@pytest.mark.parametrize(
    ("msisdn", "network"),
    [
        ("+256762000123", MobileNetwork.MTN),
        ("+256772123456", MobileNetwork.MTN),
        ("+256782000123", MobileNetwork.MTN),
        ("+256792000123", MobileNetwork.MTN),
        ("+256392000123", MobileNetwork.MTN),
        ("+256701000123", MobileNetwork.AIRTEL),
        ("256741000123", MobileNetwork.AIRTEL),
        ("+256751000123", MobileNetwork.AIRTEL),
        ("+256712000123", None),
        ("+256721000123", None),
        ("0772123456", None),
        ("+25677212345", None),
    ],
)
def test_networks_by_prefix(msisdn: str, network: MobileNetwork | None) -> None:
    assert network_for(msisdn) == network


@pytest.mark.parametrize("raw", ["0712000123", "+256721000123", "0731000123"])
def test_other_networks_are_refused_with_a_clear_message(raw: str) -> None:
    with pytest.raises(UnsupportedNumber, match="only MTN and Airtel mobile money numbers"):
        normalise_mobile_money_number(raw)


@pytest.mark.parametrize("raw", ["", "077212345", "07721234567", "+254712345678", "abc", "1234"])
def test_malformed_numbers_are_refused(raw: str) -> None:
    with pytest.raises(UnsupportedNumber):
        normalise_mobile_money_number(raw)


def test_refusals_are_domain_rule_violations() -> None:
    assert issubclass(UnsupportedNumber, DomainError)
