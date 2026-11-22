"""PROD-001: invariants of a product version's terms (amounts, terms, rate, fees).

Every rate, fee and bound below is a TEST FIXTURE, not an approved lending policy.
"""

import itertools
from dataclasses import replace
from decimal import Decimal

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lending.loan_products.application.contracts import PublishedTerms
from lending.loan_products.domain.loan_product import LoanProduct
from lending.loan_products.domain.terms import (
    MAX_TERM_BY_UNIT,
    MIN_TERM_BY_UNIT,
    Fee,
    FeeKind,
    InterestBasis,
    InvalidProduct,
    RepaymentStyle,
    TermUnit,
    VersionTerms,
    fee_problem,
    term_problem,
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
        "term_unit": "month",
        "allowed_terms": list(range(1, 13)),
        "repayment_style": "monthly_instalments",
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


def test_valid_month_terms_are_normalised() -> None:
    terms = fixture_terms()
    assert terms.term_unit is TermUnit.MONTH
    assert terms.repayment_style is RepaymentStyle.MONTHLY_INSTALMENTS
    assert terms.allowed_terms == tuple(range(1, 13))
    assert (terms.min_term, terms.max_term) == (1, 12)
    assert terms.monthly_interest_rate == Decimal("1.5")
    assert terms.interest_basis is InterestBasis.REDUCING
    assert len(terms.fees) == 2


def test_fee_list_is_stored_as_an_immutable_tuple() -> None:
    fee = Fee(name="processing", kind=FeeKind.PERCENTAGE, value=Decimal("1"))
    terms = fixture_terms(fees=[fee])
    assert terms.fees == (fee,)


def test_term_units_and_repayment_styles_match_the_contract() -> None:
    assert [u.value for u in TermUnit] == ["day", "month"]
    assert [r.value for r in RepaymentStyle] == [
        "single",
        "weekly_instalments",
        "monthly_instalments",
    ]


def day_terms(**overrides: object) -> VersionTerms:
    # The placeholder "Quick loan" shape (ADR 0007); not an approved lending policy.
    fields: dict[str, object] = {
        "term_unit": "day",
        "allowed_terms": (7, 14, 30),
        "repayment_style": "single",
        "interest_basis": "flat",
        "min_amount": ugx("50000"),
        "max_amount": ugx("2000000"),
        "fees": (),
    }
    fields.update(overrides)
    return fixture_terms(**fields)


def test_day_product_terms_are_valid() -> None:
    terms = day_terms()
    assert terms.term_unit is TermUnit.DAY
    assert terms.repayment_style is RepaymentStyle.SINGLE
    assert terms.allows(14, "day")
    assert not terms.allows(14, "month")
    assert not terms.allows(10, "day")


@pytest.mark.parametrize(
    ("overrides", "match"),
    [
        ({"repayment_style": "monthly_instalments"}, "single"),
        ({"interest_basis": "reducing"}, "flat"),
        ({"allowed_terms": (7, 400)}, "between 1 and 366"),
        ({"term_unit": "week"}, "term unit"),
    ],
)
def test_day_products_are_single_payment_flat_and_bounded(
    overrides: dict[str, object], match: str
) -> None:
    with pytest.raises(InvalidProduct, match=match):
        day_terms(**overrides)


def test_month_products_cannot_be_single_payment() -> None:
    with pytest.raises(InvalidProduct, match="monthly_instalments"):
        fixture_terms(repayment_style="single")


def test_unknown_repayment_style_is_rejected() -> None:
    with pytest.raises(InvalidProduct, match="repayment style"):
        fixture_terms(repayment_style="weekly")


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


@pytest.mark.parametrize("allowed", [(), (0, 12), (13, 12), (-1, 3), (3, 3), (1, 601)])
def test_allowed_terms_must_be_positive_ascending_and_bounded(allowed: tuple[int, ...]) -> None:
    with pytest.raises(InvalidProduct, match="term"):
        fixture_terms(allowed_terms=allowed)


def test_allowed_terms_must_be_integers() -> None:
    with pytest.raises(InvalidProduct, match="term"):
        fixture_terms(allowed_terms=(True, 2))
    with pytest.raises(InvalidProduct, match="term"):
        fixture_terms(allowed_terms="1,2")


@given(low=st.integers(-(10**9), 10**12), high=st.integers(-(10**9), 10**12))
def test_any_amount_bounds_are_accepted_iff_positive_and_ordered(low: int, high: int) -> None:
    valid = 0 < low <= high
    try:
        fixture_terms(min_amount=ugx(low), max_amount=ugx(high))
    except InvalidProduct:
        assert not valid
    else:
        assert valid


@given(terms=st.lists(st.integers(-50, 1000), min_size=1, max_size=6))
def test_any_allowed_terms_are_accepted_iff_positive_ascending_and_bounded(
    terms: list[int],
) -> None:
    ascending = all(a < b for a, b in itertools.pairwise(terms))
    valid = ascending and terms[0] >= 1 and terms[-1] <= 600
    try:
        fixture_terms(allowed_terms=tuple(terms))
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


# --- Fee limits (checked on draft, revise and publish) -------------------------------------


def fixed(value: str, name: str = "insurance") -> Fee:
    return Fee(name=name, kind=FeeKind.FIXED, value=ugx(value))


def pct(value: str, name: str = "processing") -> Fee:
    return Fee(name=name, kind=FeeKind.PERCENTAGE, value=Decimal(value))


def test_ordinary_fees_pass() -> None:
    assert fee_problem(fixture_terms()) is None


@pytest.mark.parametrize("value", ["100000", "100001"])
def test_a_fixed_fee_must_be_below_the_smallest_loan(value: str) -> None:
    problem = fee_problem(fixture_terms(fees=(fixed(value),)))
    assert problem is not None and "less than the smallest loan amount" in problem


def test_a_fixed_fee_just_below_the_smallest_loan_passes_alone() -> None:
    assert fee_problem(fixture_terms(fees=(fixed("99999"),))) is None


def test_a_percentage_fee_is_capped_at_thirty_percent() -> None:
    assert fee_problem(fixture_terms(fees=(pct("30"),))) is None
    problem = fee_problem(fixture_terms(fees=(pct("30.0001"),)))
    assert problem is not None and "30%" in problem


def test_percentage_fees_together_are_capped() -> None:
    problem = fee_problem(fixture_terms(fees=(pct("20", "a"), pct("15", "b"))))
    assert problem is not None and "add up" in problem


def test_fixed_and_percentage_fees_together_must_leave_something_to_pay_out() -> None:
    # 30% of 100,000 is 30,000; with a 70,000 fixed fee nothing is paid out.
    problem = fee_problem(fixture_terms(fees=(pct("30"), fixed("70000"))))
    assert problem is not None and "whole amount" in problem
    assert fee_problem(fixture_terms(fees=(pct("30"), fixed("69999")))) is None


# --- Minimum full-repayment period (ADR 0026, checked on draft, revise and publish) ---------


def test_terms_run_seven_to_thirty_days_or_one_month() -> None:
    # ADR 0027 (supersedes ADR 0026): nobody borrows for longer than a month.
    assert MIN_TERM_BY_UNIT == {"day": 7, "week": 1, "month": 1}
    assert MAX_TERM_BY_UNIT == {"day": 30, "week": 4, "month": 1}


@pytest.mark.parametrize(
    ("unit", "style", "basis", "terms", "words"),
    [
        ("day", "single", InterestBasis.FLAT, (3, 14), "too short"),
        ("day", "weekly_instalments", InterestBasis.FLAT, (7, 31), "too long"),
        ("day", "single", InterestBasis.FLAT, (61, 90), "too long"),
        ("month", "monthly_instalments", InterestBasis.REDUCING, (1, 3), "too long"),
    ],
)
def test_a_term_outside_seven_to_thirty_days_is_a_problem(
    unit: str, style: str, basis: InterestBasis, terms: tuple[int, ...], words: str
) -> None:
    problem = term_problem(
        fixture_terms(
            term_unit=unit, repayment_style=style, interest_basis=basis, allowed_terms=terms
        )
    )
    assert problem is not None and words in problem


@pytest.mark.parametrize(
    ("unit", "style", "basis", "terms"),
    [
        ("day", "single", InterestBasis.FLAT, (7, 14, 30)),
        ("day", "weekly_instalments", InterestBasis.FLAT, (7, 14, 21, 30)),
        ("month", "monthly_instalments", InterestBasis.REDUCING, (1,)),
    ],
)
def test_terms_within_a_month_pass(
    unit: str, style: str, basis: InterestBasis, terms: tuple[int, ...]
) -> None:
    terms_ = fixture_terms(
        term_unit=unit, repayment_style=style, interest_basis=basis, allowed_terms=terms
    )
    assert term_problem(terms_) is None


def test_weekly_payments_are_for_day_products_only() -> None:
    with pytest.raises(InvalidProduct):
        fixture_terms(
            term_unit="month",
            repayment_style="weekly_instalments",
            interest_basis=InterestBasis.REDUCING,
            allowed_terms=(1,),
        )


def test_short_terms_still_load_from_storage() -> None:
    # Older versions are not refused by the value object, only by draft and publish.
    assert fixture_terms(allowed_terms=(1, 2)).allowed_terms == (1, 2)
