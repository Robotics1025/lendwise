"""Loan quote calculation (plan Task B2). Pinned values were recomputed independently.

Rates and fees here are TEST FIXTURES, not approved lending policy.
"""

from dataclasses import replace
from datetime import UTC, date, datetime
from decimal import Decimal

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lending.origination.domain.loan_application import (
    InvalidApplication,
    ProductTerms,
    QuoteFee,
)
from lending.origination.domain.quote import Quote, compute_quote
from lending.shared.domain.money import Money

AS_OF = date(2026, 10, 25)


def ugx(amount: int | str) -> Money:
    return Money.of(amount, "UGX")


def terms(
    rate: str = "2.5", basis: str = "reducing", fees: tuple[QuoteFee, ...] = ()
) -> ProductTerms:
    return ProductTerms(
        product_id="personal-loan",
        version=1,
        min_amount=ugx("100000"),
        max_amount=ugx("5000000"),
        min_term_months=1,
        max_term_months=12,
        open_for_applications=True,
        monthly_interest_rate=Decimal(rate),
        interest_basis=basis,
        fees=fees,
    )


def amounts(quote: Quote) -> list[Decimal]:
    return [i.amount.amount for i in quote.instalments]


def test_reducing_1m_6m_2_5pct() -> None:
    quote = compute_quote(terms(), ugx(1_000_000), 6, AS_OF)

    assert amounts(quote) == [Decimal(181550)] * 6
    assert [i.interest.amount for i in quote.instalments] == [
        Decimal(v) for v in (25000, 21086, 17075, 12963, 8748, 4428)
    ]
    assert quote.total_repayable == ugx(1_089_300)
    assert quote.total_interest == ugx(89_300)
    assert quote.amount_received == ugx(1_000_000)
    assert quote.total_cost_of_credit == ugx(89_300)
    assert quote.monthly_interest_rate == Decimal("2.5000")
    assert quote.annual_interest_rate == Decimal("30.0000")
    assert quote.interest_basis == "reducing"
    assert quote.first_due_date == date(2026, 11, 25)
    assert quote.instalments[-1].due_date == date(2027, 4, 25)


def test_reducing_5m_12m_2_8pct() -> None:
    quote = compute_quote(terms(rate="2.8"), ugx(5_000_000), 12, AS_OF)

    assert amounts(quote) == [Decimal(496333)] * 11 + [Decimal(496320)]
    assert quote.total_repayable == ugx(5_955_983)


def test_single_month() -> None:
    quote = compute_quote(terms(), ugx(100_000), 1, AS_OF)

    assert amounts(quote) == [Decimal(102500)]
    assert quote.instalments[0].principal == ugx(100_000)


def test_flat_1m_6m() -> None:
    quote = compute_quote(terms(basis="flat"), ugx(1_000_000), 6, AS_OF)

    assert amounts(quote) == [Decimal(191667)] * 5 + [Decimal(191665)]
    assert quote.total_repayable == ugx(1_150_000)
    assert [i.interest.amount for i in quote.instalments] == [Decimal(25000)] * 6


def test_due_dates_clamp_month_end() -> None:
    quote = compute_quote(terms(), ugx(1_000_000), 2, date(2026, 1, 31))

    assert [i.due_date for i in quote.instalments] == [date(2026, 2, 28), date(2026, 3, 31)]


def test_fees_reduce_amount_received() -> None:
    fixed = QuoteFee(name="processing", kind="fixed", value=Decimal("5000"))
    quote = compute_quote(terms(fees=(fixed,)), ugx(1_000_000), 6, AS_OF)

    assert quote.amount_received == ugx(1_000_000 - 5000)
    assert quote.total_cost_of_credit == ugx(89_300 + 5000)
    assert [(f.name, f.amount) for f in quote.fees] == [("processing", ugx(5000))]
    # Fees are deducted up front; the repayment schedule is unchanged.
    assert quote.total_repayable == ugx(1_089_300)


def test_percentage_fee_rounds_half_up() -> None:
    pct = QuoteFee(name="processing", kind="percentage", value=Decimal("1.25"))
    quote = compute_quote(terms(fees=(pct,)), ugx(100_002), 1, AS_OF)

    # 100002 * 1.25% = 1250.025 -> 1250
    assert quote.fees[0].amount == ugx(1250)
    assert quote.amount_received == ugx(100_002 - 1250)


def test_zero_rate_spreads_principal() -> None:
    quote = compute_quote(terms(rate="0"), ugx(1_000_000), 3, AS_OF)

    assert amounts(quote) == [Decimal(333334), Decimal(333334), Decimal(333332)]
    assert quote.total_interest == ugx(0)


@pytest.mark.parametrize(
    ("amount", "term", "rate", "basis", "expected"),
    [
        # The plan formula gives payment 72921 and a last instalment of 72922 here.
        (218_755, 3, "0.0012", "flat", [72922, 72922, 72920]),
        # The plan formula gives payment 38487 and a last instalment of 38488 here.
        (249_858, 7, "1.9197", "reducing", [38488] * 6 + [38482]),
    ],
)
def test_last_instalment_never_exceeds_the_regular_payment(
    amount: int, term: int, rate: str, basis: str, expected: list[int]
) -> None:
    quote = compute_quote(terms(rate=rate, basis=basis), ugx(amount), term, AS_OF)

    assert amounts(quote) == [Decimal(v) for v in expected]


def test_quoted_at_defaults_to_start_of_as_of_day_and_can_be_given() -> None:
    assert compute_quote(terms(), ugx(1_000_000), 6, AS_OF).quoted_at == datetime(
        2026, 10, 25, tzinfo=UTC
    )
    at = datetime(2026, 10, 25, 7, 30, tzinfo=UTC)
    assert compute_quote(terms(), ugx(1_000_000), 6, AS_OF, quoted_at=at).quoted_at == at


@pytest.mark.parametrize(("amount", "term"), [(99_999, 6), (5_000_001, 6), (1_000_000, 13)])
def test_amount_outside_bounds_rejected(amount: int, term: int) -> None:
    with pytest.raises(InvalidApplication):
        compute_quote(terms(), ugx(amount), term, AS_OF)


def test_closed_version_cannot_be_quoted() -> None:
    with pytest.raises(InvalidApplication, match="not open"):
        compute_quote(replace(terms(), open_for_applications=False), ugx(1_000_000), 6, AS_OF)


@pytest.mark.parametrize("basis", ["", "balloon"])
def test_product_terms_reject_unknown_interest_basis(basis: str) -> None:
    with pytest.raises(InvalidApplication, match="interest basis"):
        terms(basis=basis)


@given(
    amount=st.integers(100_000, 5_000_000),
    term=st.integers(1, 12),
    rate=st.decimals(min_value=0, max_value=Decimal("8.3333"), places=4),
    basis=st.sampled_from(["reducing", "flat"]),
)
def test_schedule_invariants(amount: int, term: int, rate: Decimal, basis: str) -> None:
    quote = compute_quote(terms(rate=str(rate), basis=basis), ugx(amount), term, AS_OF)
    payment = quote.instalments[0].amount

    assert sum(i.principal.amount for i in quote.instalments) == amount
    assert all(
        i.principal.amount >= 0 and i.interest.amount >= 0 and i.amount.amount >= 0
        for i in quote.instalments
    )
    assert quote.instalments[-1].amount <= payment
    assert all(i.amount == payment for i in quote.instalments[:-1])
    assert all(i.amount == i.principal + i.interest for i in quote.instalments)
    assert quote.total_repayable.amount == sum(amounts(quote))
    assert quote.total_interest.amount == sum(i.interest.amount for i in quote.instalments)
    assert [i.number for i in quote.instalments] == list(range(1, term + 1))
