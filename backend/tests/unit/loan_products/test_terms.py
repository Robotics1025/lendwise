"""PROD-001: invariants of a product version's terms (amounts, terms, rate, fees).

Every rate, fee and bound below is a TEST FIXTURE, not an approved lending policy.
"""

from dataclasses import replace
from decimal import Decimal

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lending.loan_products.application.contracts import PublishedTerms
from lending.loan_products.domain.loan_product import LoanProduct
from lending.loan_products.domain.terms import (
    Fee,
    FeeKind,
    InterestBasis,
    InvalidProduct,
    RepaymentFrequency,
    VersionTerms,
)
from lending.shared.domain.money import Money
from tests.support import SUBMITTED_AT


def ugx(amount: str | int) -> Money:
    return Money.of(amount, "UGX")


def fixture_terms(**overrides: object) -> VersionTerms:
    # Test fixture only; not an approved lending policy.
    fields: dict[str, object] = {
        "currency": "UGX",
        "min_amount": ugx("100000"),
        "max_amount": ugx("5000000"),
        "min_term_months": 1,
        "max_term_months": 12,
        "monthly_interest_rate": Decimal("1.5"),
        "interest_basis": InterestBasis.REDUCING,
        "fees": (
            Fee(name="processing", kind=FeeKind.PERCENTAGE, value=Decimal("1.5")),
            Fee(name="insurance", kind=FeeKind.FIXED, value=ugx("10000")),
        ),
    }
    fields.update(overrides)
    return VersionTerms(**fields)  # type: ignore[arg-type]


# --- Valid terms ---------------------------------------------------------------------------


def test_valid_terms_default_to_monthly_repayment() -> None:
    terms = fixture_terms()
    assert terms.repayment_frequency is RepaymentFrequency.MONTHLY
    assert terms.monthly_interest_rate == Decimal("1.5")
    assert terms.interest_basis is InterestBasis.REDUCING
    assert len(terms.fees) == 2


def test_fee_list_is_stored_as_an_immutable_tuple() -> None:
    fee = Fee(name="processing", kind=FeeKind.PERCENTAGE, value=Decimal("1"))
    terms = fixture_terms(fees=[fee])
    assert terms.fees == (fee,)


def test_only_monthly_repayment_is_supported() -> None:
    assert [f.value for f in RepaymentFrequency] == ["monthly"]


# --- Currency and amount bounds -------------------------------------------------------------


def test_amount_bounds_must_use_the_product_currency() -> None:
    with pytest.raises(InvalidProduct, match="currency"):
        fixture_terms(currency="KES")


def test_unsupported_currency_is_rejected() -> None:
    with pytest.raises(InvalidProduct, match="currency"):
        fixture_terms(currency="EUR")


@pytest.mark.parametrize(
    ("low", "high"), [("0", "100"), ("500", "100"), ("-1", "100")], ids=["zero", "inverted", "neg"]
)
def test_amount_bounds_must_be_positive_and_ordered(low: str, high: str) -> None:
    with pytest.raises(InvalidProduct, match="amount"):
        fixture_terms(min_amount=ugx(low), max_amount=ugx(high))


@pytest.mark.parametrize(("low", "high"), [(0, 12), (13, 12), (-1, 3)])
def test_term_bounds_must_be_positive_and_ordered(low: int, high: int) -> None:
    with pytest.raises(InvalidProduct, match="term"):
        fixture_terms(min_term_months=low, max_term_months=high)


def test_term_bounds_must_be_integers() -> None:
    with pytest.raises(InvalidProduct, match="term"):
        fixture_terms(min_term_months=True)


@given(low=st.integers(-(10**9), 10**12), high=st.integers(-(10**9), 10**12))
def test_any_amount_bounds_are_accepted_iff_positive_and_ordered(low: int, high: int) -> None:
    valid = 0 < low <= high
    try:
        fixture_terms(min_amount=ugx(low), max_amount=ugx(high))
    except InvalidProduct:
        assert not valid
    else:
        assert valid


@given(low=st.integers(-50, 1000), high=st.integers(-50, 1000))
def test_any_term_bounds_are_accepted_iff_positive_and_ordered(low: int, high: int) -> None:
    valid = 1 <= low <= high
    try:
        fixture_terms(min_term_months=low, max_term_months=high)
    except InvalidProduct:
        assert not valid
    else:
        assert valid


# --- Monthly interest rate -----------------------------------------------------------------


@pytest.mark.parametrize("rate", ["0", "100", "18.5", "0.0001", "99.9999", "12.50000"])
def test_rate_within_range_and_precision_is_accepted(rate: str) -> None:
    assert fixture_terms(monthly_interest_rate=Decimal(rate)).monthly_interest_rate == Decimal(rate)


@pytest.mark.parametrize("rate", ["-0.0001", "100.0001", "250"])
def test_rate_outside_zero_to_hundred_is_rejected(rate: str) -> None:
    with pytest.raises(InvalidProduct, match="rate"):
        fixture_terms(monthly_interest_rate=Decimal(rate))


def test_rate_with_more_than_four_decimal_places_is_rejected() -> None:
    with pytest.raises(InvalidProduct, match="decimal places"):
        fixture_terms(monthly_interest_rate=Decimal("18.50001"))


@pytest.mark.parametrize("rate", [18.5, 18, "18.5", Decimal("NaN"), Decimal("Infinity")])
def test_rate_must_be_a_finite_decimal(rate: object) -> None:
    with pytest.raises(InvalidProduct, match="rate"):
        fixture_terms(monthly_interest_rate=rate)


@given(st.decimals(min_value=0, max_value=100, places=4, allow_nan=False, allow_infinity=False))
def test_any_rate_with_at_most_four_places_in_range_is_accepted(rate: Decimal) -> None:
    assert fixture_terms(monthly_interest_rate=rate).monthly_interest_rate == rate


@given(
    whole=st.integers(0, 99),
    fraction=st.integers(1, 9).map(lambda d: Decimal(d).scaleb(-5)),
    extra=st.decimals(min_value=0, max_value=Decimal("0.9999"), places=4),
)
def test_any_rate_with_a_fifth_significant_place_is_rejected(
    whole: int, fraction: Decimal, extra: Decimal
) -> None:
    rate = Decimal(whole) + extra + fraction
    with pytest.raises(InvalidProduct):
        fixture_terms(monthly_interest_rate=rate)


@given(
    st.one_of(
        st.decimals(max_value=Decimal("-0.0001"), places=4, allow_nan=False, allow_infinity=False),
        st.decimals(min_value=Decimal("100.0001"), places=4, allow_nan=False, allow_infinity=False),
    )
)
def test_any_rate_outside_range_is_rejected(rate: Decimal) -> None:
    with pytest.raises(InvalidProduct, match="rate"):
        fixture_terms(monthly_interest_rate=rate)


def test_annual_rate_is_twelve_times_monthly() -> None:
    terms = fixture_terms(monthly_interest_rate=Decimal("2.5000"))
    assert terms.annual_interest_rate == Decimal("30.0000")
    assert f"{terms.annual_interest_rate:f}" == "30.0000"


@pytest.mark.parametrize("basis", [None, "", "balloon"])
def test_interest_basis_required(basis: object) -> None:
    with pytest.raises(InvalidProduct, match="interest basis"):
        fixture_terms(interest_basis=basis)


@pytest.mark.parametrize("basis", ["reducing", "flat"])
def test_interest_basis_accepts_known_values(basis: str) -> None:
    assert fixture_terms(interest_basis=basis).interest_basis is InterestBasis(basis)


@given(
    rate=st.decimals(
        min_value=0, max_value=Decimal("8.3333"), places=4, allow_nan=False, allow_infinity=False
    ),
    basis=st.sampled_from(list(InterestBasis)),
)
def test_monthly_rate_round_trips_through_published_terms(
    rate: Decimal, basis: InterestBasis
) -> None:
    product = LoanProduct.create(
        id="personal-loan",
        terms=fixture_terms(monthly_interest_rate=rate, interest_basis=basis),
        drafted_by="maker-1",
        drafted_at=SUBMITTED_AT,
    )
    product.publish(1, approver_id="checker-1", approval_reference="P-1", published_at=SUBMITTED_AT)

    published = PublishedTerms.of("personal-loan", product.versions[0])

    assert Decimal(published.monthly_interest_rate) == rate
    assert published.monthly_interest_rate == f"{rate.quantize(Decimal('0.0001')):f}"
    assert Decimal(published.annual_interest_rate) == rate * 12
    assert published.interest_basis == basis.value


# --- Fees ----------------------------------------------------------------------------------


def test_fixed_fee_must_be_money() -> None:
    with pytest.raises(InvalidProduct, match="fixed fee"):
        Fee(name="insurance", kind=FeeKind.FIXED, value=Decimal("10000"))


def test_percentage_fee_must_be_a_decimal() -> None:
    with pytest.raises(InvalidProduct, match="percentage fee"):
        Fee(name="processing", kind=FeeKind.PERCENTAGE, value=ugx("1"))


@pytest.mark.parametrize("value", ["-1", "100.5", "1.00001"])
def test_percentage_fee_follows_rate_rules(value: str) -> None:
    with pytest.raises(InvalidProduct):
        Fee(name="processing", kind=FeeKind.PERCENTAGE, value=Decimal(value))


def test_fixed_fee_cannot_be_negative() -> None:
    with pytest.raises(InvalidProduct, match="negative"):
        Fee(name="insurance", kind=FeeKind.FIXED, value=ugx("-1"))


def test_fee_requires_a_name() -> None:
    with pytest.raises(InvalidProduct, match="name"):
        Fee(name="  ", kind=FeeKind.FIXED, value=ugx("1"))


def test_fee_name_is_trimmed() -> None:
    assert Fee(name=" insurance ", kind=FeeKind.FIXED, value=ugx("1")).name == "insurance"


def test_fixed_fee_currency_must_match_product() -> None:
    fee = Fee(name="insurance", kind=FeeKind.FIXED, value=Money.of("10", "USD"))
    with pytest.raises(InvalidProduct, match="currency"):
        fixture_terms(fees=(fee,))


def test_fee_names_are_unique_within_a_version() -> None:
    fee = Fee(name="processing", kind=FeeKind.PERCENTAGE, value=Decimal("1"))
    with pytest.raises(InvalidProduct, match="duplicate"):
        fixture_terms(fees=(fee, replace(fee, name="Processing")))


def test_fee_kind_must_be_known() -> None:
    with pytest.raises(InvalidProduct, match="kind"):
        Fee(name="x", kind="bonus", value=Decimal("1"))  # type: ignore[arg-type]
