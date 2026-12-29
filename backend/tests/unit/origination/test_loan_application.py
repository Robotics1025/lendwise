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
    OfferDeclined,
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
from lending.origination.domain.quote import compute_quote
from lending.shared.domain.model import DomainError, StateConflict
from lending.shared.domain.money import Money
from tests.support import SUBMITTED_AT

from .test_lifecycle import profile

DECIDED_AT = SUBMITTED_AT + timedelta(hours=2)


SLA_DUE_AT = SUBMITTED_AT + timedelta(days=1)


def submit(terms: ProductTerms, amount: str = "1000000", term: int = 6) -> LoanApplication:
    return LoanApplication.submit(
        id=uuid4(),
        borrower_id="borrower-1",
        terms=terms,
        amount=Money.of(amount, "UGX"),
        term=term,
        term_unit="month",
        submitted_at=SUBMITTED_AT,
        applicant=profile(),
        sla_due_at=SLA_DUE_AT,
    )


def approve(
    app: LoanApplication, terms: ProductTerms, actor_id: str = "officer-1", note: str = "ok"
) -> None:
    app.approve(
        actor_id=actor_id,
        reason_codes=("A01",),
        note=note,
        decided_at=DECIDED_AT,
        offer_quote=compute_quote(terms, app.amount, app.term, DECIDED_AT.date()),
        offer_expires_at=DECIDED_AT + timedelta(days=7),
    )


def reject(app: LoanApplication, actor_id: str = "officer-1", note: str = "no") -> None:
    app.reject(actor_id=actor_id, reason_codes=("R01",), note=note, decided_at=DECIDED_AT)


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
            term=6,
            term_unit="month",
            submitted_at=SUBMITTED_AT,
            applicant=profile(),
            sla_due_at=SLA_DUE_AT,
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
            term=6,
            term_unit="month",
            submitted_at=datetime(2026, 10, 1, 9, 0),  # noqa: DTZ001
            applicant=profile(),
            sla_due_at=SLA_DUE_AT,
        )


@given(st.integers(100_000, 5_000_000), st.integers(1, 12))
def test_any_amount_and_term_within_bounds_is_accepted(amount: int, term: int) -> None:
    terms = ProductTerms(
        product_id="p",
        version=1,
        min_amount=Money.of("100000", "UGX"),
        max_amount=Money.of("5000000", "UGX"),
        term_unit="month",
        allowed_terms=tuple(range(1, 13)),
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
            term_unit="month",
            allowed_terms=tuple(range(1, 13)),
            open_for_applications=True,
            monthly_interest_rate=Decimal("2.5"),
            interest_basis="reducing",
        )


# --- Decisions record actor, reason codes, note and timestamp -----------------------------


def test_approval_records_decision_and_emits_loan_approved(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)
    app.pull_events()

    approve(app, personal_loan_v1, note="  Income verified  ")

    assert app.status is ApplicationStatus.APPROVED
    assert app.decision is not None
    assert app.decision.actor_id == "officer-1"
    assert app.decision.reason_codes == ("A01",)
    assert app.decision.note == "Income verified"
    assert app.decision.decided_at == DECIDED_AT
    [event] = app.pull_events()
    assert isinstance(event, LoanApproved)
    assert (event.actor_id, event.reason_codes, event.occurred_at) == (
        "officer-1",
        ("A01",),
        DECIDED_AT,
    )


def test_rejection_records_decision_and_emits_event(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)
    app.pull_events()

    reject(app, note="Incomplete documents")

    assert app.status is ApplicationStatus.REJECTED
    assert app.decision is not None
    assert (app.decision.actor_id, app.decision.reason_codes, app.decision.decided_at) == (
        "officer-1",
        ("R01",),
        DECIDED_AT,
    )
    [event] = app.pull_events()
    assert isinstance(event, ApplicationRejected)
    assert (event.actor_id, event.reason_codes, event.occurred_at) == (
        "officer-1",
        ("R01",),
        DECIDED_AT,
    )


def _reconstitute(**overrides: object) -> LoanApplication:
    fields: dict[str, object] = {
        "id": uuid4(),
        "borrower_id": "borrower-1",
        "product_id": "personal-loan",
        "product_version": 1,
        "amount": Money.of("1000000", "UGX"),
        "term": 6,
        "term_unit": "month",
        "submitted_at": SUBMITTED_AT,
        "sla_due_at": SLA_DUE_AT,
        "status": ApplicationStatus.SUBMITTED,
        "decision": None,
    }
    fields.update(overrides)
    return LoanApplication(**fields)  # type: ignore[arg-type]


def decision(outcome: DecisionOutcome, codes: tuple[str, ...] = ("R01",)) -> Decision:
    return Decision(outcome, "officer-1", codes, "note", DECIDED_AT)


def test_reconstitution_rejects_decided_status_without_decision() -> None:
    with pytest.raises(DomainError, match="decision"):
        _reconstitute(status=ApplicationStatus.APPROVED)


def test_reconstitution_rejects_decision_on_undecided_application() -> None:
    with pytest.raises(DomainError, match="decision"):
        _reconstitute(decision=decision(DecisionOutcome.APPROVE))


def test_reconstitution_rejects_outcome_status_mismatch() -> None:
    with pytest.raises(DomainError, match="decision"):
        _reconstitute(status=ApplicationStatus.APPROVED, decision=decision(DecisionOutcome.REJECT))


def test_reconstitution_rejects_naive_submission_time() -> None:
    with pytest.raises(DomainError, match="timezone"):
        _reconstitute(submitted_at=datetime(2026, 10, 1, 9, 0))  # noqa: DTZ001


def test_reconstitution_accepts_consistent_decided_state() -> None:
    rejected = decision(DecisionOutcome.REJECT)
    app = _reconstitute(status=ApplicationStatus.REJECTED, decision=rejected)
    assert app.decision == rejected


def test_reconstitution_accepts_pre_0002_history_without_codes_profile_or_offer() -> None:
    legacy = decision(DecisionOutcome.APPROVE, codes=())
    app = _reconstitute(status=ApplicationStatus.APPROVED, decision=legacy)
    assert (app.applicant, app.offer, app.decision) == (None, None, legacy)


def test_decision_requires_reason_codes(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)
    with pytest.raises(InvalidApplication, match="reason codes"):
        app.reject(actor_id="officer-1", reason_codes=(), note="", decided_at=DECIDED_AT)
    assert app.status is ApplicationStatus.SUBMITTED


def test_decision_cannot_predate_submission(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)
    with pytest.raises(InvalidApplication, match="predate"):
        app.reject(
            actor_id="officer-1",
            reason_codes=("R01",),
            note="",
            decided_at=SUBMITTED_AT - timedelta(seconds=1),
        )


def test_borrower_cannot_decide_own_application(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)
    with pytest.raises(SelfDecisionNotAllowed):
        approve(app, personal_loan_v1, actor_id="borrower-1")


# --- No application is approved twice -----------------------------------------------------


def test_approved_application_cannot_be_approved_again(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)
    approve(app, personal_loan_v1)
    app.pull_events()

    with pytest.raises(StateConflict):
        approve(app, personal_loan_v1, actor_id="officer-2")

    assert app.pull_events() == []
    assert app.decision is not None and app.decision.actor_id == "officer-1"


@pytest.mark.parametrize("first", ["approve", "reject"])
@pytest.mark.parametrize("second", ["approve", "reject"])
def test_decided_application_cannot_be_redecided(
    personal_loan_v1: ProductTerms, first: str, second: str
) -> None:
    app = submit(personal_loan_v1)
    decide = {"approve": lambda: approve(app, personal_loan_v1), "reject": lambda: reject(app)}
    decide[first]()
    with pytest.raises(StateConflict):
        decide[second]()


# --- Offer decline ------------------------------------------------------------------------


def test_decline_offer_moves_to_offer_declined_and_emits_event(
    personal_loan_v1: ProductTerms,
) -> None:
    app = submit(personal_loan_v1)
    approve(app, personal_loan_v1)
    app.pull_events()
    at = DECIDED_AT + timedelta(hours=1)

    app.decline_offer(borrower_id="borrower-1", at=at)

    assert app.status is ApplicationStatus.OFFER_DECLINED
    assert app.acceptance is None
    [event] = app.pull_events()
    assert isinstance(event, OfferDeclined)
    assert (event.occurred_at, event.application_id, event.borrower_id) == (
        at,
        app.id,
        "borrower-1",
    )


def test_decline_offer_requires_utc_timestamp(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)
    approve(app, personal_loan_v1)
    with pytest.raises(DomainError, match="timezone"):
        app.decline_offer(
            borrower_id="borrower-1",
            at=datetime(2026, 10, 1, 12, 0),  # noqa: DTZ001
        )


def test_another_borrower_cannot_decline_offer(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)
    approve(app, personal_loan_v1)
    with pytest.raises(InvalidApplication, match="applicant"):
        app.decline_offer(borrower_id="borrower-2", at=DECIDED_AT + timedelta(hours=1))
    assert app.status is ApplicationStatus.APPROVED


@pytest.mark.parametrize("late", [timedelta(0), timedelta(seconds=1)])
def test_decline_at_or_after_expiry_is_state_conflict(
    personal_loan_v1: ProductTerms, late: timedelta
) -> None:
    app = submit(personal_loan_v1)
    approve(app, personal_loan_v1)
    assert app.offer is not None
    with pytest.raises(StateConflict, match="expired"):
        app.decline_offer(borrower_id="borrower-1", at=app.offer.expires_at + late)
    assert app.status is ApplicationStatus.APPROVED


def test_decline_twice_is_state_conflict(personal_loan_v1: ProductTerms) -> None:
    app = submit(personal_loan_v1)
    approve(app, personal_loan_v1)
    at = DECIDED_AT + timedelta(hours=1)
    app.decline_offer(borrower_id="borrower-1", at=at)
    with pytest.raises(StateConflict):
        app.decline_offer(borrower_id="borrower-1", at=at)


def test_decline_already_accepted_offer_is_state_conflict(
    personal_loan_v1: ProductTerms,
) -> None:
    app = submit(personal_loan_v1)
    approve(app, personal_loan_v1)
    assert app.offer is not None
    at = DECIDED_AT + timedelta(hours=1)
    app.accept_offer(
        borrower_id="borrower-1",
        total_repayable=app.offer.quote.total_repayable,
        confirmation_text=app.offer.confirmation_text_required,
        at=at,
    )
    with pytest.raises(StateConflict):
        app.decline_offer(borrower_id="borrower-1", at=at)


def test_decline_submitted_or_rejected_application_is_state_conflict(
    personal_loan_v1: ProductTerms,
) -> None:
    submitted = submit(personal_loan_v1)
    with pytest.raises(StateConflict):
        submitted.decline_offer(borrower_id="borrower-1", at=DECIDED_AT)

    rejected = submit(personal_loan_v1)
    reject(rejected)
    with pytest.raises(StateConflict):
        rejected.decline_offer(borrower_id="borrower-1", at=DECIDED_AT)


def test_reconstitution_validates_offer_declined_invariants(
    personal_loan_v1: ProductTerms,
) -> None:
    with pytest.raises(DomainError, match="offer"):
        _reconstitute(
            status=ApplicationStatus.OFFER_DECLINED,
            decision=decision(DecisionOutcome.APPROVE),
        )
    app = submit(personal_loan_v1)
    approve(app, personal_loan_v1)
    with pytest.raises(DomainError, match="decision"):
        _reconstitute(
            status=ApplicationStatus.OFFER_DECLINED,
            decision=decision(DecisionOutcome.REJECT),
            offer=app.offer,
        )
