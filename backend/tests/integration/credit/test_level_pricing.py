"""Loan prices live on the levels (ADR 0032). Rates and fees are TEST FIXTURES, not policy."""

from __future__ import annotations

import pytest

from lending.credit.application.commands import (
    DraftPolicy,
    LevelInput,
    PolicyTermsInput,
    PublishPolicy,
)
from lending.credit.application.errors import NoLimitPolicy
from lending.credit.application.service import CreditService
from lending.credit.domain.ladder import InvalidLimit
from lending.credit.domain.policy import InvalidPolicy
from lending.shared.application.errors import PermissionDenied
from tests.credit_support import SEED_LEVELS, terms_input

from .conftest import APPROVER, BORROWER, OFFICER, PM
from .test_credit_service import close, publish_seed


def test_each_level_has_its_own_price(credit: CreditService) -> None:
    levels = tuple(
        LevelInput(i, a, rate, "1.5")
        for i, (a, rate) in enumerate(
            zip(SEED_LEVELS, ("2.8", "2.6", "2.4", "2.2", "2.0", "1.8"), strict=True), start=1
        )
    )
    terms = PolicyTermsInput(levels, 1, 30, "50000")
    credit.draft_policy(PM, DraftPolicy("draft-1", terms))
    credit.publish_policy(APPROVER, PublishPolicy("publish-1", 1))

    mine = credit.my_loan_terms(BORROWER)
    assert (mine.terms_id, mine.policy_version, mine.level) == ("level-1", 1, 1)
    assert (mine.monthly_interest_rate, mine.fee_percent) == ("2.8", "1.5")
    assert (mine.min_amount, mine.max_amount, mine.weeks) == ("50000", "100000", (1, 2, 3, 4))

    at_five = credit.terms_at(1, 5)
    assert at_five is not None and at_five.monthly_interest_rate == "2.0"
    assert credit.terms_at(1, 7) is None and credit.terms_at(9, 1) is None


def test_a_promotion_moves_the_borrower_to_the_next_price(
    credit: CreditService, clock: object
) -> None:
    publish_seed(credit)
    close(credit, "repaid_on_time", "loan-1", clock)  # type: ignore[arg-type]
    terms = credit.loan_terms("b-1")
    assert terms is not None and (terms.terms_id, terms.max_amount) == ("level-2", "200000")


def test_new_levels_must_be_priced_and_within_the_legal_cap(credit: CreditService) -> None:
    unpriced = PolicyTermsInput(
        tuple(LevelInput(i, a) for i, a in enumerate(SEED_LEVELS, 1)), 1, 30
    )
    with pytest.raises(InvalidLimit, match="interest rate and fee"):
        credit.draft_policy(PM, DraftPolicy("draft-1", unpriced))
    with pytest.raises(InvalidLimit, match="legal cap"):
        credit.draft_policy(PM, DraftPolicy("draft-2", terms_input(rate="3")))
    with pytest.raises(InvalidPolicy, match="fee"):
        credit.draft_policy(PM, DraftPolicy("draft-3", terms_input(fee="31")))
    with pytest.raises(InvalidPolicy, match="smallest loan"):
        credit.draft_policy(PM, DraftPolicy("draft-4", terms_input(min_amount="150000")))


def test_borrower_terms_need_a_borrower_and_a_priced_policy(credit: CreditService) -> None:
    with pytest.raises(NoLimitPolicy):
        credit.my_loan_terms(BORROWER)
    publish_seed(credit)
    with pytest.raises(PermissionDenied):
        credit.my_loan_terms(OFFICER)


def test_a_manual_limit_may_go_up_to_the_top_level(credit: CreditService) -> None:
    from lending.credit.application.commands import AdjustLimit

    from .conftest import CREDIT_MANAGER

    publish_seed(credit)
    view = credit.adjust_limit(
        CREDIT_MANAGER, AdjustLimit("adjust-1", "b-1", "2000000", "Long good history")
    )
    assert view.limit == "2000000"
    with pytest.raises(InvalidLimit, match="top level"):
        credit.adjust_limit(
            CREDIT_MANAGER, AdjustLimit("adjust-2", "b-1", "2000001", "Long good history")
        )
