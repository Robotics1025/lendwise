"""Onboarding integrity rules (ADR 0022): locked name and payout number, proven payout number,
consents that follow the notice version, questionnaire contacts that are someone else."""

from __future__ import annotations

from datetime import timedelta
from uuid import uuid4

import pytest

from lending.identity.domain.account import (
    Account,
    BorrowerProfile,
    InvalidAccount,
    PayoutNumberMismatch,
    ProfileLocked,
    parse_credit_profile,
)
from lending.shared.domain.model import StateConflict
from tests.unit.identity.test_account import CONSENTS, NOTICES, NOW, PROFILE, account


def onboard(target: Account, **overrides: object) -> tuple[str, ...]:
    fields: dict[str, object] = {
        "full_name": "Amina Nakato",
        "mobile_money_number": "0772123456",
        "consents": CONSENTS,
        "notice_versions": NOTICES,
        "profile": BorrowerProfile.parse(PROFILE),
        "at": NOW,
    }
    fields.update(overrides)
    return target.complete_onboarding(**fields)  # type: ignore[arg-type]


def phone_account() -> Account:
    return Account.register_with_phone(id=uuid4(), phone="0772123456", pin_hash="h", at=NOW)


def test_first_onboarding_reports_no_changes() -> None:
    assert onboard(account()) == ()


def test_changes_are_reported_by_field_name() -> None:
    target = account()
    onboard(target)
    changed = onboard(target, full_name="Amina N. Nakato", mobile_money_number="0701000123")
    assert changed == ("full_name", "mobile_money_number")
    assert onboard(target, full_name="Amina N. Nakato", mobile_money_number="0701000123") == ()


@pytest.mark.parametrize(
    "change", [{"full_name": "Someone Else"}, {"mobile_money_number": "0701000123"}]
)
def test_name_and_payout_number_lock_with_the_identity(change: dict[str, str]) -> None:
    target = account()
    onboard(target)
    with pytest.raises(ProfileLocked) as caught:
        onboard(target, identity_locked=True, **change)
    assert isinstance(caught.value, StateConflict)
    assert target.onboarding is not None and target.onboarding.full_name == "Amina Nakato"


def test_other_answers_may_change_while_locked() -> None:
    target = account()
    onboard(target)
    changed = onboard(
        target, identity_locked=True, profile=BorrowerProfile.parse({**PROFILE, "address": "Kira"})
    )
    assert changed == ("profile",)


def test_a_phone_account_is_paid_to_its_sign_in_number() -> None:
    target = phone_account()
    with pytest.raises(PayoutNumberMismatch) as caught:
        onboard(target, mobile_money_number="0701000123")
    assert caught.value.field == "mobile_money_number"
    onboard(target, mobile_money_number="+256772123456")
    assert target.payout_number == "+256772123456"


def test_an_email_account_has_a_payout_number_only_once_its_phone_is_verified() -> None:
    target = account()
    onboard(target)
    assert target.payout_number is None
    target.verify_phone("+256772123456", at=NOW)
    assert target.payout_number == "+256772123456"


def test_a_consent_is_recorded_again_when_its_notice_version_changes() -> None:
    target = account()
    onboard(target)
    later = NOW + timedelta(days=3)
    onboard(target, at=later, notice_versions={**NOTICES, "privacy_notice": "privacy-v2"})
    assert target.onboarding is not None
    privacy = target.onboarding.consent("privacy_notice")
    credit = target.onboarding.consent("credit_reference_check")
    assert privacy is not None and (privacy.notice_version, privacy.recorded_at) == (
        "privacy-v2",
        later,
    )
    assert credit is not None and credit.recorded_at == NOW


def test_the_marketing_toggle_updates_the_consent_record() -> None:
    target = account()
    onboard(target)
    later = NOW + timedelta(days=1)
    target.set_marketing(True, notice_version="marketing-v2", at=later)
    assert target.marketing_opt_in
    assert target.onboarding is not None
    consent = target.onboarding.consent("marketing")
    assert consent is not None
    assert (consent.granted, consent.notice_version, consent.recorded_at) == (
        True,
        "marketing-v2",
        later,
    )
    target.set_marketing(True, notice_version="marketing-v3", at=later + timedelta(days=1))
    consent = target.onboarding.consent("marketing")
    assert consent is not None and consent.recorded_at == later  # nothing changed


def test_the_marketing_toggle_before_onboarding_only_sets_the_flag() -> None:
    target = account()
    target.set_marketing(True, notice_version="marketing-v1", at=NOW)
    assert target.marketing_opt_in and target.onboarding is None


ANSWERS: dict[str, object] = {
    "residence_years": "2_4",
    "home_owner": "self",
    "relationship_status": "single",
    "dependants": "0",
    "in_school": "no",
    "education": "secondary",
    "employment": "full_time",
    "job_role": "Teacher",
    "industry": "Education",
    "job_years": "2_4",
    "pay_frequency": "monthly",
    "income_band": "350k_700k",
    "borrowed_last_year": "never",
    "family_phone": "0701000123",
    "family_name": "Sarah Nakato",
    "family_relationship": "sibling",
    "heard_from": "friend_family",
}


def test_a_contact_may_not_be_the_borrowers_mobile_money_number() -> None:
    with pytest.raises(InvalidAccount, match="someone else's number") as caught:
        parse_credit_profile({**ANSWERS, "family_phone": "0772123456"}, (None, "256772123456"))
    assert caught.value.field == "family_phone"
    assert parse_credit_profile(ANSWERS, (None, "256772123456"))["family_phone"] == (
        "+256701000123"
    )


@pytest.mark.parametrize(
    ("field", "value"),
    [("family_name", "Sarah 1"), ("family_name", "<b>x</b>"), ("job_role", "Teach\x00er")],
)
def test_questionnaire_text_is_clean(field: str, value: str) -> None:
    with pytest.raises(InvalidAccount) as caught:
        parse_credit_profile({**ANSWERS, field: value}, ())
    assert caught.value.field == field


def test_credit_profile_accepts_the_current_app_questions_only() -> None:
    """The phone app (Figma Q1-Q3 and the family contact) no longer asks about school,
    job title, years in the job or the contact's relationship; its bands are accepted."""
    answers = {
        k: v
        for k, v in ANSWERS.items()
        if k not in {"in_school", "job_role", "job_years", "family_relationship"}
    }
    answers["dependants"] = "1_2"
    parsed = parse_credit_profile(answers, own_numbers=["+256772123456"])
    assert parsed["dependants"] == "1_2"
    assert "in_school" not in parsed and "job_role" not in parsed


def test_profile_keeps_a_home_pin_inside_uganda() -> None:
    fields = {**PROFILE, "home_latitude": 0.3476, "home_longitude": 32.5825}
    profile = BorrowerProfile.parse(fields)
    assert (profile.home_latitude, profile.home_longitude) == (0.3476, 32.5825)
    assert BorrowerProfile.parse(dict(PROFILE)).home_latitude is None


@pytest.mark.parametrize(
    "pin",
    [
        {"home_latitude": 51.5, "home_longitude": -0.12},
        {"home_latitude": 0.34},
        {"home_latitude": "0.34", "home_longitude": "32.5"},
    ],
)
def test_profile_refuses_a_bad_home_pin(pin: dict[str, object]) -> None:
    with pytest.raises(InvalidAccount):
        BorrowerProfile.parse({**PROFILE, **pin})
