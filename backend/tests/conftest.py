from decimal import Decimal

import pytest

from lending.origination.domain.loan_application import ProductTerms
from lending.shared.domain.money import Money


@pytest.fixture
def personal_loan_v1() -> ProductTerms:
    # Test fixture only; not an approved lending policy.
    return ProductTerms(
        product_id="personal-loan",
        version=1,
        min_amount=Money.of("100000", "UGX"),
        max_amount=Money.of("5000000", "UGX"),
        term_unit="month",
        allowed_terms=tuple(range(1, 13)),
        open_for_applications=True,
        monthly_interest_rate=Decimal("2.5"),
        interest_basis="reducing",
    )
