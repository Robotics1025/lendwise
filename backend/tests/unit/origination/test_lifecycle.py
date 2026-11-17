"""Task B4 domain rules: applicant profile, SLA deadlines, assignment, reason codes, offers.

Rates and fees are TEST FIXTURES, not approved lending policy.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest

from lending.origination.domain.applicant import ApplicantProfile, IncomeSource
from lending.origination.domain.events import (
    ApplicationAssigned,
    ApplicationRejected,
    LoanApproved,
    OfferAccepted,
    OfferExpired,
)
from lending.origination.domain.loan_application import (
    ApplicationStatus,
    InvalidApplication,
    LoanApplication,
    ProductTerms,
    SelfDecisionNotAllowed,
)
from lending.origination.domain.offer import Offer
from lending.origination.domain.quote import compute_quote
from lending.origination.domain.reason_codes import ReasonCodeCatalog
from lending.origination.domain.sla import BusinessCalendar, business_deadline
from lending.shared.domain.model import DomainError, StateConflict
from lending.shared.domain.money import Money

KAMPALA = ZoneInfo("Africa/Kampala")
CALENDAR = BusinessCalendar(timezone=KAMPALA, day_start=time(8), day_end=time(17))
SUBMITTED = datetime(2026, 10, 25, 6, 0, tzinfo=UTC)  # Sunday 09:00 in Kampala
DECIDED = SUBMITTED + timedelta(hours=3)
EXPIRES = DECIDED + timedelta(days=7)
CATALOG = ReasonCodeCatalog.load(Path(__file__).resolve().parents[3] / "config/reason-codes.json")


def profile_fields(**overrides: Any) -> dict[str, Any]:
    fields: dict[str, Any] = {
        "nin": "CM90012345678A",
        "date_of_birth": "1990-05-17",
        "mobile_money_number": "256772123456",
        "income_source": "salaried",
        "monthly_income": "1500000",
        "existing_loans": "0",
        "purpose": "School fees",
        "weekly_affordable_repayment": "60000",
    }
    fields.update(overrides)
    return fields


def profile(**overrides: Any) -> ApplicantProfile:
    return ApplicantProfile.parse(profile_fields(**overrides), currency="UGX")


def new_application(terms: ProductTerms, borrower_id: str = "borrower-1") -> LoanApplication:
    application = LoanApplication.submit(
        id=uuid4(),
        borrower_id=borrower_id,
        terms=terms,
        amount=Money.of("1000000", "UGX"),
        term=6,
        term_unit="month",
        submitted_at=SUBMITTED,
        applicant=profile(),
        sla_due_at=business_deadline(SUBMITTED, 24, CALENDAR),
    )
    application.pull_events()
    return application


def approved(terms: ProductTerms) -> LoanApplication:
    application = new_application(terms)
    application.approve(
        actor_id="officer-1",
        reason_codes=("A01",),
        note="Payslips checked",
        decided_at=DECIDED,
        offer_quote=compute_quote(terms, Money.of("1000000", "UGX"), 6, date(2026, 10, 25)),
        offer_expires_at=EXPIRES,
    )
    application.pull_events()
    return application


def total(application: LoanApplication) -> Money:
    assert application.offer is not None
    return application.offer.quote.total_repayable


def text(application: LoanApplication) -> str:
    assert application.offer is not None
    return application.offer.confirmation_text_required


# --- Applicant profile ---------------------------------------------------------------------


def test_profile_parses_primitives_into_typed_values() -> None:
    parsed = profile()

    assert parsed.date_of_birth == date(1990, 5, 17)
    # `salaried` is the older spelling of `salary` (ADR 0025).
    assert parsed.income_source is IncomeSource.SALARY
    assert parsed.monthly_income == Money.of("1500000", "UGX")
    assert parsed.weekly_affordable_repayment == Money.of("60000", "UGX")


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("nin", "CM9001234567"),  # too short
        ("nin", "cm90012345678a"),  # lower case
        ("nin", "1M90012345678A"),  # must start with two letters
        ("nin", "XM90012345678A"),  # identity's rule: CM or CF (ADR 0022)
        ("nin", "CA90012345678A"),
        ("date_of_birth", "17/05/1990"),
        ("date_of_birth", "2026-02-30"),
        ("mobile_money_number", "0772123456"),
        ("mobile_money_number", "254712345678"),
        ("mobile_money_number", "2567721234567"),
        ("income_source", "lottery"),
        ("monthly_income", "-1"),
        ("monthly_income", "1,500,000"),
        ("monthly_income", "100.5"),
        ("existing_loans", "abc"),
        ("weekly_affordable_repayment", "-5"),
        ("monthly_income", "1000000001"),
        ("existing_loans", "1000000001"),
        ("weekly_affordable_repayment", "1000000001"),
        ("purpose", "ab"),
        ("purpose", "x" * 201),
        ("purpose", "   "),
        ("purpose", "School\u0000fees"),
        ("purpose", "School\u202efees"),
    ],
)
def test_each_bad_profile_field_is_rejected_by_name(field: str, value: str) -> None:
    with pytest.raises(InvalidApplication, match=field):
        profile(**{field: value})


REQUIRED = ("nin", "date_of_birth", "mobile_money_number", "purpose")
OPTIONAL = ("income_source", "monthly_income", "existing_loans", "weekly_affordable_repayment")


@pytest.mark.parametrize("field", REQUIRED)
def test_missing_profile_field_is_rejected_by_name(field: str) -> None:
    fields = profile_fields()
    del fields[field]
    with pytest.raises(InvalidApplication, match=field):
        ApplicantProfile.parse(fields, currency="UGX")


@pytest.mark.parametrize(
    "field", ["monthly_income", "existing_loans", "weekly_affordable_repayment"]
)
def test_declared_amounts_up_to_one_billion_are_accepted(field: str) -> None:
    assert getattr(profile(**{field: "1000000000"}), field) == Money.of("1000000000", "UGX")


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("salaried", IncomeSource.SALARY),
        ("salary", IncomeSource.SALARY),
        ("casual", IncomeSource.CASUAL),
        ("remittances", IncomeSource.REMITTANCES),
        ("pension", IncomeSource.PENSION),
    ],
)
def test_income_source_takes_onboarding_values_and_the_older_spelling(
    raw: str, expected: IncomeSource
) -> None:
    assert profile(income_source=raw).income_source is expected


def test_income_answers_are_optional() -> None:
    """ADR 0014: the app asks only for the purpose; missing income answers mean not asked."""
    fields = {k: v for k, v in profile_fields().items() if k not in OPTIONAL}
    parsed = ApplicantProfile.parse(fields, currency="UGX")
    assert all(getattr(parsed, name) is None for name in OPTIONAL)


@pytest.mark.parametrize(
    ("dob", "ok"),
    [
        ("2008-10-25", True),  # turns 18 on the submission date
        ("2008-10-26", False),  # 17 until tomorrow
        ("1950-10-26", True),  # 75, turns 76 tomorrow
        ("1950-10-25", False),  # turns 76 on the submission date
    ],
)
def test_age_must_be_18_to_75_on_the_submission_date(dob: str, ok: bool) -> None:
    applicant = profile(date_of_birth=dob)
    if ok:
        applicant.check_age(date(2026, 10, 25))
    else:
        with pytest.raises(InvalidApplication, match="date_of_birth"):
            applicant.check_age(date(2026, 10, 25))


def test_submission_rejects_an_underage_applicant(personal_loan_v1: ProductTerms) -> None:
    with pytest.raises(InvalidApplication, match="date_of_birth"):
        LoanApplication.submit(
            id=uuid4(),
            borrower_id="borrower-1",
            terms=personal_loan_v1,
            amount=Money.of("1000000", "UGX"),
            term=6,
            term_unit="month",
            submitted_at=SUBMITTED,
            applicant=profile(date_of_birth="2010-01-01"),
            sla_due_at=SUBMITTED + timedelta(days=1),
        )


def test_the_18th_birthday_counts_from_midnight_in_kampala(
    personal_loan_v1: ProductTerms,
) -> None:
    # 01:00 on 25 October in Kampala is still 24 October in UTC; the applicant is 18.
    at = datetime(2026, 10, 24, 22, 0, tzinfo=UTC)
    application = LoanApplication.submit(
        id=uuid4(),
        borrower_id="borrower-1",
        terms=personal_loan_v1,
        amount=Money.of("1000000", "UGX"),
        term=6,
        term_unit="month",
        submitted_at=at,
        applicant=profile(date_of_birth="2008-10-25"),
        sla_due_at=at + timedelta(days=1),
    )
    assert application.submitted_at == at


def test_the_application_layer_can_give_the_local_submission_date(
    personal_loan_v1: ProductTerms,
) -> None:
    with pytest.raises(InvalidApplication, match="date_of_birth"):
        LoanApplication.submit(
            id=uuid4(),
            borrower_id="borrower-1",
            terms=personal_loan_v1,
            amount=Money.of("1000000", "UGX"),
            term=6,
            term_unit="month",
            submitted_at=SUBMITTED,
            submitted_on=date(2026, 10, 24),
            applicant=profile(date_of_birth="2008-10-25"),
            sla_due_at=SUBMITTED + timedelta(days=1),
        )


# --- SLA business hours --------------------------------------------------------------------


def kampala(*args: int) -> datetime:
    return datetime(*args, tzinfo=KAMPALA)


def test_friday_afternoon_plus_24_business_hours_is_wednesday_1300() -> None:
    # Fri 1 h + Mon 9 h + Tue 9 h + Wed 5 h = 24 h
    deadline = business_deadline(kampala(2026, 10, 23, 16, 0), 24, CALENDAR)
    assert deadline == kampala(2026, 10, 28, 13, 0)
    assert deadline.tzinfo is UTC


def test_saturday_submission_starts_counting_monday_0800() -> None:
    assert business_deadline(kampala(2026, 10, 24, 11, 0), 1, CALENDAR) == kampala(
        2026, 10, 26, 9, 0
    )


def test_before_opening_starts_at_opening_and_after_closing_rolls_to_next_day() -> None:
    assert business_deadline(kampala(2026, 10, 26, 6, 0), 2, CALENDAR) == kampala(
        2026, 10, 26, 10, 0
    )
    assert business_deadline(kampala(2026, 10, 26, 18, 0), 2, CALENDAR) == kampala(
        2026, 10, 27, 10, 0
    )


def test_deadline_ending_exactly_at_closing_stays_that_day() -> None:
    assert business_deadline(kampala(2026, 10, 26, 8, 0), 9, CALENDAR) == kampala(
        2026, 10, 26, 17, 0
    )


def test_naive_start_is_rejected() -> None:
    with pytest.raises(DomainError):
        business_deadline(datetime(2026, 10, 26, 8, 0), 1, CALENDAR)  # noqa: DTZ001


# --- Assignment ----------------------------------------------------------------------------


def test_assign_moves_submitted_to_in_review(personal_loan_v1: ProductTerms) -> None:
    application = new_application(personal_loan_v1)

    application.assign("officer-1", at=DECIDED, assigned_by="manager-1")

    assert application.status is ApplicationStatus.IN_REVIEW
    assert application.assignee_id == "officer-1"
    [event] = application.pull_events()
    assert isinstance(event, ApplicationAssigned)
    assert (event.assignee_id, event.assigned_by, event.previous_assignee_id) == (
        "officer-1",
        "manager-1",
        None,
    )


def test_reassign_while_in_review(personal_loan_v1: ProductTerms) -> None:
    application = new_application(personal_loan_v1)
    application.assign("officer-1", at=DECIDED, assigned_by="officer-1")
    application.assign("officer-2", at=DECIDED, assigned_by="manager-1")

    assert (application.status, application.assignee_id) == (
        ApplicationStatus.IN_REVIEW,
        "officer-2",
    )


def test_decided_application_cannot_be_assigned(personal_loan_v1: ProductTerms) -> None:
    with pytest.raises(StateConflict):
        approved(personal_loan_v1).assign("officer-2", at=EXPIRES, assigned_by="manager-1")


def test_applicant_cannot_be_assigned_their_own_application(
    personal_loan_v1: ProductTerms,
) -> None:
    with pytest.raises(SelfDecisionNotAllowed):
        new_application(personal_loan_v1).assign("borrower-1", at=DECIDED, assigned_by="manager-1")


# --- Decisions with reason codes -----------------------------------------------------------


def test_approve_from_in_review_issues_offer_expiring_after_validity(
    personal_loan_v1: ProductTerms,
) -> None:
    application = new_application(personal_loan_v1)
    application.assign("officer-1", at=DECIDED, assigned_by="officer-1")
    application.pull_events()
    quote = compute_quote(personal_loan_v1, Money.of("1000000", "UGX"), 6, date(2026, 10, 25))

    application.approve(
        actor_id="officer-1",
        reason_codes=("A01",),
        note="",
        decided_at=DECIDED,
        offer_quote=quote,
        offer_expires_at=DECIDED + timedelta(days=7),
    )

    assert application.status is ApplicationStatus.APPROVED
    assert application.offer == Offer(quote=quote, issued_at=DECIDED, expires_at=EXPIRES)
    assert application.decision is not None
    assert application.decision.reason_codes == ("A01",)
    [event] = application.pull_events()
    assert isinstance(event, LoanApproved)
    assert event.reason_codes == ("A01",)
    assert event.offer_total_repayable == Money.of("1089300", "UGX")
    assert event.offer_expires_at == EXPIRES


def test_reject_records_codes_and_note_but_event_omits_the_note(
    personal_loan_v1: ProductTerms,
) -> None:
    application = new_application(personal_loan_v1)

    application.reject(
        actor_id="officer-1",
        reason_codes=("R01", "R04"),
        note="Debt ratio too high",
        decided_at=DECIDED,
    )

    assert application.status is ApplicationStatus.REJECTED
    assert application.decision is not None
    assert application.decision.note == "Debt ratio too high"
    [event] = application.pull_events()
    assert isinstance(event, ApplicationRejected)
    assert event.reason_codes == ("R01", "R04")
    assert not hasattr(event, "note")


@pytest.mark.parametrize("codes", [(), ("R01", "R02", "R03", "R04", "R05"), ("R01", "R01")])
def test_decision_needs_one_to_four_distinct_codes(
    personal_loan_v1: ProductTerms, codes: tuple[str, ...]
) -> None:
    with pytest.raises(InvalidApplication, match="reason codes"):
        new_application(personal_loan_v1).reject(
            actor_id="officer-1", reason_codes=codes, note="", decided_at=DECIDED
        )


def test_offer_must_price_this_application(personal_loan_v1: ProductTerms) -> None:
    other = compute_quote(personal_loan_v1, Money.of("2000000", "UGX"), 6, date(2026, 10, 25))
    with pytest.raises(InvalidApplication, match="offer"):
        new_application(personal_loan_v1).approve(
            actor_id="officer-1",
            reason_codes=("A01",),
            note="",
            decided_at=DECIDED,
            offer_quote=other,
            offer_expires_at=EXPIRES,
        )


def test_offer_must_expire_after_it_is_issued(personal_loan_v1: ProductTerms) -> None:
    quote = compute_quote(personal_loan_v1, Money.of("1000000", "UGX"), 6, date(2026, 10, 25))
    with pytest.raises(DomainError, match="expir"):
        new_application(personal_loan_v1).approve(
            actor_id="officer-1",
            reason_codes=("A01",),
            note="",
            decided_at=DECIDED,
            offer_quote=quote,
            offer_expires_at=DECIDED,
        )


def test_note_is_limited_to_1000_characters(personal_loan_v1: ProductTerms) -> None:
    with pytest.raises(InvalidApplication, match="note"):
        new_application(personal_loan_v1).reject(
            actor_id="officer-1", reason_codes=("R01",), note="x" * 1001, decided_at=DECIDED
        )


def test_self_decision_is_still_rejected(personal_loan_v1: ProductTerms) -> None:
    with pytest.raises(SelfDecisionNotAllowed):
        new_application(personal_loan_v1).reject(
            actor_id="borrower-1", reason_codes=("R01",), note="", decided_at=DECIDED
        )


# --- Reason-code catalogue -----------------------------------------------------------------


def test_catalogue_is_marked_as_a_draft_needing_client_approval() -> None:
    assert "draft" in CATALOG.status and "approval" in CATALOG.status
    assert {c.code for c in CATALOG.codes} == {"R01", "R02", "R03", "R04", "R05", "A01"}


@pytest.mark.parametrize(
    ("outcome", "codes", "message"),
    [
        ("reject", ("R99",), "unknown"),
        ("approve", ("R01",), "outcome"),
        ("reject", ("A01",), "outcome"),
        ("reject", (), "1 to 4"),
        ("reject", ("R01", "R02", "R03", "R04", "R05"), "1 to 4"),
    ],
)
def test_catalogue_rejects_bad_codes(outcome: str, codes: tuple[str, ...], message: str) -> None:
    with pytest.raises(InvalidApplication, match=message):
        CATALOG.check(outcome, codes)


def test_catalogue_accepts_matching_codes() -> None:
    CATALOG.check("reject", ("R01", "R02", "R03", "R04"))
    CATALOG.check("approve", ("A01",))


# --- Offer acceptance ----------------------------------------------------------------------


def test_confirmation_text_is_exact() -> None:
    assert Offer(
        quote=compute_quote(
            ProductTerms(
                product_id="p",
                version=1,
                min_amount=Money.of("100000", "UGX"),
                max_amount=Money.of("5000000", "UGX"),
                term_unit="month",
                allowed_terms=tuple(range(1, 13)),
                open_for_applications=True,
                monthly_interest_rate=Decimal("2.5"),
                interest_basis="reducing",
            ),
            Money.of("1000000", "UGX"),
            6,
            date(2026, 10, 25),
        ),
        issued_at=DECIDED,
        expires_at=EXPIRES,
    ).confirmation_text_required == ("I understand I will repay UGX 1,089,300 by 25 Apr 2027")


def test_accept_offer_moves_to_offer_accepted(personal_loan_v1: ProductTerms) -> None:
    application = approved(personal_loan_v1)
    at = DECIDED + timedelta(days=1)

    application.accept_offer(
        borrower_id="borrower-1",
        total_repayable=total(application),
        confirmation_text=text(application),
        at=at,
    )

    assert application.status is ApplicationStatus.OFFER_ACCEPTED
    assert application.acceptance is not None
    assert application.acceptance.accepted_at == at
    assert application.acceptance.total_repayable == Money.of("1089300", "UGX")
    [event] = application.pull_events()
    assert isinstance(event, OfferAccepted) and event.borrower_id == "borrower-1"


def test_accept_with_wrong_total_is_state_conflict(personal_loan_v1: ProductTerms) -> None:
    application = approved(personal_loan_v1)
    with pytest.raises(StateConflict, match="total"):
        application.accept_offer(
            borrower_id="borrower-1",
            total_repayable=Money.of("1089299", "UGX"),
            confirmation_text=text(application),
            at=DECIDED + timedelta(days=1),
        )
    assert application.status is ApplicationStatus.APPROVED


@pytest.mark.parametrize("late", [timedelta(0), timedelta(seconds=1)])
def test_accept_at_or_after_expiry_is_state_conflict(
    personal_loan_v1: ProductTerms, late: timedelta
) -> None:
    application = approved(personal_loan_v1)
    with pytest.raises(StateConflict, match="expired"):
        application.accept_offer(
            borrower_id="borrower-1",
            total_repayable=total(application),
            confirmation_text=text(application),
            at=EXPIRES + late,
        )


def test_accept_twice_is_state_conflict(personal_loan_v1: ProductTerms) -> None:
    application = approved(personal_loan_v1)
    args: dict[str, Any] = {
        "borrower_id": "borrower-1",
        "total_repayable": total(application),
        "confirmation_text": text(application),
        "at": DECIDED + timedelta(days=1),
    }
    application.accept_offer(**args)
    with pytest.raises(StateConflict):
        application.accept_offer(**args)


def test_accept_with_wrong_confirmation_text_is_rejected(personal_loan_v1: ProductTerms) -> None:
    application = approved(personal_loan_v1)
    with pytest.raises(InvalidApplication, match="confirmation"):
        application.accept_offer(
            borrower_id="borrower-1",
            total_repayable=total(application),
            confirmation_text="I agree",
            at=DECIDED + timedelta(days=1),
        )


def test_another_borrower_cannot_accept(personal_loan_v1: ProductTerms) -> None:
    application = approved(personal_loan_v1)
    with pytest.raises(InvalidApplication):
        application.accept_offer(
            borrower_id="borrower-2",
            total_repayable=total(application),
            confirmation_text=text(application),
            at=DECIDED + timedelta(days=1),
        )


def test_rejected_application_has_no_offer_to_accept(personal_loan_v1: ProductTerms) -> None:
    application = new_application(personal_loan_v1)
    application.reject(actor_id="officer-1", reason_codes=("R01",), note="", decided_at=DECIDED)
    with pytest.raises(StateConflict):
        application.accept_offer(
            borrower_id="borrower-1",
            total_repayable=Money.of("1", "UGX"),
            confirmation_text="x",
            at=DECIDED,
        )


# --- Offer expiry --------------------------------------------------------------------------


def test_expire_offer_after_expiry(personal_loan_v1: ProductTerms) -> None:
    application = approved(personal_loan_v1)

    application.expire_offer(EXPIRES)

    assert application.status is ApplicationStatus.OFFER_EXPIRED
    [event] = application.pull_events()
    assert isinstance(event, OfferExpired) and event.occurred_at == EXPIRES


def test_offer_cannot_expire_early_or_twice(personal_loan_v1: ProductTerms) -> None:
    application = approved(personal_loan_v1)
    with pytest.raises(StateConflict):
        application.expire_offer(EXPIRES - timedelta(seconds=1))
    application.expire_offer(EXPIRES)
    with pytest.raises(StateConflict):
        application.expire_offer(EXPIRES)


# --- Reconstitution ------------------------------------------------------------------------


def test_reconstitution_rejects_in_review_without_assignee(personal_loan_v1: ProductTerms) -> None:
    application = new_application(personal_loan_v1)
    with pytest.raises(DomainError, match="assignee"):
        LoanApplication(
            id=application.id,
            borrower_id="borrower-1",
            product_id="personal-loan",
            product_version=1,
            amount=application.amount,
            term=6,
            term_unit="month",
            submitted_at=SUBMITTED,
            sla_due_at=application.sla_due_at,
            status=ApplicationStatus.IN_REVIEW,
            decision=None,
        )


def test_reconstitution_rejects_accepted_status_without_acceptance(
    personal_loan_v1: ProductTerms,
) -> None:
    source = approved(personal_loan_v1)
    with pytest.raises(DomainError, match="acceptance"):
        LoanApplication(
            id=source.id,
            borrower_id="borrower-1",
            product_id="personal-loan",
            product_version=1,
            amount=source.amount,
            term=6,
            term_unit="month",
            submitted_at=SUBMITTED,
            sla_due_at=source.sla_due_at,
            status=ApplicationStatus.OFFER_ACCEPTED,
            decision=source.decision,
            offer=source.offer,
        )
