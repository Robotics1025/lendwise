from __future__ import annotations

import pytest

from lending.identity.domain.customer_search import CustomerQuery


@pytest.mark.parametrize("raw", [None, "", "   "])
def test_a_blank_query_lists_everyone(raw: str | None) -> None:
    assert CustomerQuery.parse(raw) is None


@pytest.mark.parametrize(
    ("raw", "digits"),
    [
        ("0772 123 456", "772123456"),
        ("+256-772-123456", "772123456"),
        ("256772123456", "772123456"),
        ("456", "456"),
        ("12", None),
        ("amy", None),
    ],
)
def test_phone_numbers_are_matched_without_country_code_or_leading_zero(
    raw: str, digits: str | None
) -> None:
    query = CustomerQuery.parse(raw)
    assert query is not None and query.phone_digits == digits


def test_a_query_matches_name_email_phone_or_nin_ending() -> None:
    query = CustomerQuery.parse("678a")
    assert query is not None and query.nin_suffix == "678A"
    assert query.matches(name=None, email=None, phones=(), nin="CF90012345678A")
    assert not query.matches(name=None, email=None, phones=(), nin="CF90012345678B")
    name = CustomerQuery.parse("  Nakato ")
    assert name is not None and name.nin_suffix is None
    assert name.matches(name="Amy NAKATO", email=None, phones=(None,), nin=None)
    phone = CustomerQuery.parse("0772123456")
    assert phone is not None
    assert phone.matches(name=None, email=None, phones=(None, "+256772123456"), nin=None)
    assert not phone.matches(name=None, email=None, phones=("+256701000222",), nin=None)
