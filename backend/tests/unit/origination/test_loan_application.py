"""ORIG-001 domain acceptance criteria."""

from dataclasses import replace
from datetime import datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lending.origination.domain.events import (
    ApplicationRejected,
    ApplicationSubmitted,
    LoanApproved,
)
from lending.origination.domain.loan_application import (
    ApplicationStatus,
    Decision,
    DecisionOutcome,
    InvalidApplication,
    LoanApplication,
    ProductTerms,
    SelfDecisionNotAllowed,
)
from lending.shared.domain.model import DomainError, StateConflict
from lending.shared.domain.money import Money
from tests.support import SUBMITTED_AT

DECIDED_AT = SUBMITTED_AT + timedelta(hours=2)


def submit(terms: ProductTerms, amount: str = "1000000", term: int = 6) -> LoanApplication:
    return LoanApplication.submit(
        id=uuid4(),
        borrower_id="borrower-1",
        terms=terms,
        amount=Money.of(amount, "UGX"),
        term_months=term,
        submitted_at=SUBMITTED_AT,
    )


# --- Submission respects the selected product version -------------------------------------


def test_submit_records_product_version_and_emits_event(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)

    assert app.status is ApplicationStatus.SUBMITTED
    assert (app.product_id, app.product_version) == ("personal-loan", 1)
    [event] = app.pull_events()
    assert isinstance(event, ApplicationSubmitted)
    assert event.application_id == app.id
    assert event.amount == Money.of("1000000", "UGX")
    assert event.occurred_at == SUBMITTED_AT


@pytest.mark.parametrize("amount", ["99999", "5000001", "0"])
def test_amount_outside_product_bounds_is_rejected(
    personal_loan_v1: ProductTerms, amount: str
) -> None:
    with pytest.raises(InvalidApplication, match="amount"):
        submit(personal_loan_v1, amount=amount)


@pytest.mark.parametrize("term", [0, 13])
def test_term_outside_product_bounds_is_rejected(personal_loan_v1: ProductTerms, term: int) -> None:
    with pytest.raises(InvalidApplication, match="term"):
        submit(personal_loan_v1, term=term)


def test_currency_must_match_product(personal_loan_v1: ProductTerms) -> None:
    with pytest.raises(InvalidApplication, match="currency"):
        LoanApplication.submit(
            id=uuid4(),
            borrower_id="borrower-1",
            terms=personal_loan_v1,
            amount=Money.of("1000", "USD"),
            term_months=6,
            submitted_at=SUBMITTED_AT,
        )


def test_closed_product_version_is_rejected(personal_loan_v1: ProductTerms) -> None:
    closed = replace(personal_loan_v1, open_for_applications=False)
    with pytest.raises(InvalidApplication, match="not open"):
        submit(closed)


def test_naive_submission_time_is_rejected(personal_loan_v1: ProductTerms) -> None:
    with pytest.raises(DomainError, match="timezone"):
        LoanApplication.submit(
            id=uuid4(),
            borrower_id="borrower-1",
            terms=personal_loan_v1,
            amount=Money.of("1000000", "UGX"),
            term_months=6,
            submitted_at=datetime(2026, 10, 1, 9, 0),  # noqa: DTZ001
        )


@given(st.integers(100_000, 5_000_000), st.integers(1, 12))
def test_any_amount_and_term_within_bounds_is_accepted(amount: int, term: int) -> None:
    terms = ProductTerms(
        product_id="p",
        version=1,
        min_amount=Money.of("100000", "UGX"),
        max_amount=Money.of("5000000", "UGX"),
        min_term_months=1,
        max_term_months=12,
        open_for_applications=True,
        monthly_interest_rate=Decimal("2.5"),
        interest_basis="reducing",
    )
    assert submit(terms, amount=str(amount), term=term).status is ApplicationStatus.SUBMITTED


def test_product_terms_reject_inverted_bounds() -> None:
    with pytest.raises(DomainError):
        ProductTerms(
            product_id="p",
            version=1,
            min_amount=Money.of("5000", "UGX"),
            max_amount=Money.of("100", "UGX"),
            min_term_months=1,
            max_term_months=12,
            open_for_applications=True,
            monthly_interest_rate=Decimal("2.5"),
            interest_basis="reducing",
        )


# --- Decisions record actor, reason and timestamp -----------------------------------------


def test_approval_records_decision_and_emits_loan_approved(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)
    app.pull_events()

    app.approve(actor_id="officer-1", reason="  Income verified  ", decided_at=DECIDED_AT)

    assert app.status is ApplicationStatus.APPROVED
    assert app.decision is not None
    assert app.decision.actor_id == "officer-1"
    assert app.decision.reason == "Income verified"
    assert app.decision.decided_at == DECIDED_AT
    [event] = app.pull_events()
    assert isinstance(event, LoanApproved)
    assert (event.actor_id, event.reason, event.occurred_at) == (
        "officer-1",
        "Income verified",
        DECIDED_AT,
    )


def test_rejection_records_decision_and_emits_event(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)
    app.pull_events()

    app.reject(actor_id="officer-1", reason="Incomplete documents", decided_at=DECIDED_AT)

    assert app.status is ApplicationStatus.REJECTED
    assert app.decision is not None
    assert (app.decision.actor_id, app.decision.reason, app.decision.decided_at) == (
        "officer-1",
        "Incomplete documents",
        DECIDED_AT,
    )
    [event] = app.pull_events()
    assert isinstance(event, ApplicationRejected)
    assert (event.actor_id, event.reason, event.occurred_at) == (
        "officer-1",
        "Incomplete documents",
        DECIDED_AT,
    )


def _reconstitute(**overrides: object) -> LoanApplication:
    fields: dict[str, object] = {
        "id": uuid4(),
        "borrower_id": "borrower-1",
        "product_id": "personal-loan",
        "product_version": 1,
        "amount": Money.of("1000000", "UGX"),
        "term_months": 6,
        "submitted_at": SUBMITTED_AT,
        "status": ApplicationStatus.SUBMITTED,
        "decision": None,
    }
    fields.update(overrides)
    return LoanApplication(**fields)  # type: ignore[arg-type]


def test_reconstitution_rejects_decided_status_without_decision() -> None:
    with pytest.raises(DomainError, match="decision"):
        _reconstitute(status=ApplicationStatus.APPROVED)


def test_reconstitution_rejects_decision_on_undecided_application() -> None:
    decision = Decision(DecisionOutcome.APPROVE, "officer-1", "ok", DECIDED_AT)
    with pytest.raises(DomainError, match="decision"):
        _reconstitute(decision=decision)


def test_reconstitution_rejects_outcome_status_mismatch() -> None:
    decision = Decision(DecisionOutcome.REJECT, "officer-1", "no", DECIDED_AT)
    with pytest.raises(DomainError, match="decision"):
        _reconstitute(status=ApplicationStatus.APPROVED, decision=decision)


def test_reconstitution_rejects_naive_submission_time() -> None:
    with pytest.raises(DomainError, match="timezone"):
        _reconstitute(submitted_at=datetime(2026, 10, 1, 9, 0))  # noqa: DTZ001


def test_reconstitution_accepts_consistent_decided_state() -> None:
    decision = Decision(DecisionOutcome.REJECT, "officer-1", "no", DECIDED_AT)
    app = _reconstitute(status=ApplicationStatus.REJECTED, decision=decision)
    assert app.decision == decision


@pytest.mark.parametrize("reason", ["", "   "])
def test_decision_requires_reason(personal_loan_v1: ProductTerms, reason: str) -> None:
    app = submit(personal_loan_v1)
    with pytest.raises(DomainError, match="reason"):
        app.approve(actor_id="officer-1", reason=reason, decided_at=DECIDED_AT)
    assert app.status is ApplicationStatus.SUBMITTED


def test_decision_cannot_predate_submission(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)
    with pytest.raises(InvalidApplication, match="predate"):
        app.approve(
            actor_id="officer-1", reason="ok", decided_at=SUBMITTED_AT - timedelta(seconds=1)
        )


def test_borrower_cannot_decide_own_application(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)
    with pytest.raises(SelfDecisionNotAllowed):
        app.approve(actor_id="borrower-1", reason="ok", decided_at=DECIDED_AT)


# --- No application is approved twice -----------------------------------------------------


def test_approved_application_cannot_be_approved_again(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)
    app.approve(actor_id="officer-1", reason="ok", decided_at=DECIDED_AT)
    app.pull_events()

    with pytest.raises(StateConflict):
        app.approve(actor_id="officer-2", reason="again", decided_at=DECIDED_AT)

    assert app.pull_events() == []
    assert app.decision is not None and app.decision.actor_id == "officer-1"


@pytest.mark.parametrize("first", ["approve", "reject"])
@pytest.mark.parametrize("second", ["approve", "reject"])
def test_decided_application_cannot_be_redecided(
    personal_loan_v1: ProductTerms, first: str, second: str
) -> None:
    app = submit(personal_loan_v1)
    getattr(app, first)(actor_id="officer-1", reason="ok", decided_at=DECIDED_AT)
    with pytest.raises(StateConflict):
        getattr(app, second)(actor_id="officer-1", reason="ok", decided_at=DECIDED_AT)
