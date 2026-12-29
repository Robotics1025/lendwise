"""Task B8 domain rules: email, password policy, Google linking, onboarding, sessions, tokens."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest

from lending.identity.domain.account import (
    Account,
    BorrowerProfile,
    CodePurpose,
    Consent,
    EmailCode,
    EmploymentStatus,
    IncomeSource,
    InvalidAccount,
    Onboarding,
    PasswordAlreadySet,
    Session,
    TokenPurpose,
    VerificationToken,
    check_password_policy,
    digest,
    email_code_digest,
    normalise_email,
)
from lending.shared.domain.money import Money

NOW = datetime(2026, 10, 26, 9, 0, tzinfo=UTC)
NOTICES = {
    "privacy_notice": "privacy-v1",
    "credit_reference_check": "crb-v1",
    "accurate_information": "accurate-v1",
    "identity_verification": "idv-v1",
    "marketing": "marketing-v1",
}
CONSENTS = {
    "privacy_notice": True,
    "credit_reference_check": True,
    "accurate_information": True,
    "identity_verification": True,
    "marketing": False,
}
PROFILE: dict[str, object] = {
    "nationality": " Ugandan ",
    "district": "Wakiso",
    "address": "Kireka,   Kira parish",
    "employment_status": "employed",
    "occupation": "Teacher",
    "employer": "Kireka Primary School",
    "income_source": "salary",
    "monthly_income": "1200000",
}


def account(**overrides: object) -> Account:
    fields: dict[str, object] = {
        "id": uuid4(),
        "email": "amina@example.com",
        "email_verified": True,
        "roles": frozenset({"borrower"}),
        "created_at": NOW,
        "password_hash": "hash",
    }
    fields.update(overrides)
    return Account(**fields)  # type: ignore[arg-type]


def onboard(target: Account, at: datetime = NOW, **overrides: object) -> None:
    fields: dict[str, object] = {
        "full_name": "  Amina   Nakato ",
        "mobile_money_number": "256772123456",
        "consents": CONSENTS,
        "notice_versions": NOTICES,
        "profile": BorrowerProfile.parse(PROFILE),
        "at": at,
    }
    fields.update(overrides)
    target.complete_onboarding(**fields)  # type: ignore[arg-type]


@pytest.mark.parametrize(
    ("raw", "expected"),
    [(" Amina@Example.COM ", "amina@example.com"), ("a.b+c@x.co", "a.b+c@x.co")],
)
def test_email_is_trimmed_and_lower_cased(raw: str, expected: str) -> None:
    assert normalise_email(raw) == expected


@pytest.mark.parametrize("raw", ["", "amina", "a@b", "a b@example.com", "x" * 250 + "@ex.com"])
def test_invalid_email_is_rejected(raw: str) -> None:
    with pytest.raises(InvalidAccount, match="email"):
        normalise_email(raw)


@pytest.mark.parametrize(("length", "ok"), [(9, False), (10, True), (128, True), (129, False)])
def test_password_must_be_10_to_128_characters(length: int, ok: bool) -> None:
    if ok:
        check_password_policy("p" * length)
    else:
        with pytest.raises(InvalidAccount, match="10 to 128"):
            check_password_policy("p" * length)


def test_digest_is_sha256_hex() -> None:
    assert len(digest("token")) == 64 and digest("token") != "token"


# --- Google linking ------------------------------------------------------------------------


def test_phone_verification_matches_onboarding_and_changes_invalidate_it() -> None:
    target = account()
    with pytest.raises(InvalidAccount):
        target.verify_phone("+256772123456", at=NOW)
    onboard(target)
    with pytest.raises(InvalidAccount):
        target.verify_phone("+256772123457", at=NOW)
    target.verify_phone("+256772123456", at=NOW)
    onboard(target)
    assert target.phone_verified_at == NOW
    assert target.phone_verified_number == "+256772123456"
    onboard(target, mobile_money_number="256772123457")
    assert target.phone_verified_number is None
    assert target.phone_verified_at is None


def test_inactive_account_cannot_verify_phone() -> None:
    target = account(active=False)
    onboard(target)
    with pytest.raises(InvalidAccount):
        target.verify_phone("+256772123456", at=NOW)


def test_linking_google_to_a_verified_account_keeps_the_password() -> None:
    target = account()
    target.link_google("google-sub-1", display_name="Amina")
    assert (target.google_subject, target.password_hash, target.display_name) == (
        "google-sub-1",
        "hash",
        "Amina",
    )


def test_linking_google_to_an_unverified_account_drops_the_unproven_password() -> None:
    target = account(email_verified=False)
    target.link_google("google-sub-1", display_name=None)
    assert target.email_verified and target.password_hash is None


def test_an_email_linked_to_another_google_account_is_rejected() -> None:
    target = account(google_subject="google-sub-1")
    with pytest.raises(InvalidAccount, match="different Google account"):
        target.link_google("google-sub-2", display_name=None)


# --- Onboarding ----------------------------------------------------------------------------


def test_onboarding_records_profile_and_consents_with_notice_versions() -> None:
    target = account()
    onboard(target)

    assert target.onboarding_completed
    assert target.display_name == "Amina Nakato"
    assert target.mobile_money_number == "256772123456"
    assert target.onboarding is not None
    privacy = target.onboarding.consent("privacy_notice")
    assert privacy is not None
    assert (privacy.granted, privacy.recorded_at, privacy.notice_version) == (
        True,
        NOW,
        "privacy-v1",
    )


@pytest.mark.parametrize(
    "kind",
    ["privacy_notice", "credit_reference_check", "accurate_information", "identity_verification"],
)
def test_required_consents_must_be_given(kind: str) -> None:
    consents = {**CONSENTS, "marketing": True}
    consents[kind] = False
    with pytest.raises(InvalidAccount, match=kind):
        onboard(account(), consents=consents)


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("full_name", "A"),
        ("full_name", "x" * 101),
        ("full_name", "Amina 2"),
        ("full_name", "Amina\x00"),
        ("mobile_money_number", "25677212345"),
        ("mobile_money_number", "0712123456"),  # not MTN or Airtel
        ("mobile_money_number", "+1555123456"),
    ],
)
def test_onboarding_profile_rules(field: str, value: str) -> None:
    with pytest.raises(InvalidAccount) as caught:
        onboard(account(), **{field: value})
    assert caught.value.field == field


@pytest.mark.parametrize("typed", ["0772123456", "+256772123456", "256 772 123 456"])
def test_onboarding_accepts_typed_payout_number_forms(typed: str) -> None:
    target = account()
    onboard(target, mobile_money_number=typed)
    assert target.mobile_money_number == "256772123456"


def test_resubmitting_keeps_first_consent_timestamps_and_records_marketing_change() -> None:
    target = account()
    onboard(target)
    later = NOW + timedelta(days=2)

    onboard(
        target,
        at=later,
        full_name="Amina N.",
        consents={**CONSENTS, "marketing": True},
    )

    assert target.onboarding is not None
    assert target.onboarding.completed_at == NOW
    assert target.onboarding.full_name == "Amina N."
    privacy, marketing = (
        target.onboarding.consent("privacy_notice"),
        target.onboarding.consent("marketing"),
    )
    assert privacy is not None and privacy.recorded_at == NOW
    assert marketing is not None and (marketing.granted, marketing.recorded_at) == (True, later)


def test_new_consents_are_recorded_with_their_notice_versions() -> None:
    target = account()
    onboard(target)
    assert target.onboarding is not None
    accurate = target.onboarding.consent("accurate_information")
    idv = target.onboarding.consent("identity_verification")
    assert accurate is not None and (accurate.granted, accurate.notice_version) == (
        True,
        "accurate-v1",
    )
    assert idv is not None and (idv.granted, idv.notice_version) == (True, "idv-v1")


def test_a_missing_consent_answer_is_refused() -> None:
    consents = {k: v for k, v in CONSENTS.items() if k != "identity_verification"}
    with pytest.raises(InvalidAccount, match="identity_verification must be true or false"):
        onboard(account(), consents=consents)


# --- Borrower profile ------------------------------------------------------------------------


def test_onboarding_records_the_borrower_profile_normalised() -> None:
    target = account()
    onboard(target)
    assert target.onboarding is not None
    profile = target.onboarding.profile
    assert profile == BorrowerProfile(
        nationality="Ugandan",
        district="WAKISO",
        address="Kireka, Kira parish",
        employment_status=EmploymentStatus.EMPLOYED,
        occupation="Teacher",
        employer="Kireka Primary School",
        income_source=IncomeSource.SALARY,
        monthly_income=Money(Decimal(1_200_000), "UGX"),
    )


@pytest.mark.parametrize("employer", [None, "", "   "])
def test_a_blank_employer_is_none(employer: str | None) -> None:
    assert BorrowerProfile.parse({**PROFILE, "employer": employer}).employer is None


@pytest.mark.parametrize("income", ["0", "1000000000", " 250000 "])
def test_monthly_income_accepts_whole_shillings_up_to_one_billion(income: str) -> None:
    profile = BorrowerProfile.parse({**PROFILE, "monthly_income": income})
    assert profile.monthly_income == Money(Decimal(income.strip()), "UGX")


@pytest.mark.parametrize(
    ("field", "value", "message"),
    [
        ("nationality", "U", "nationality must be Ugandan"),
        ("nationality", "Kenyan", "nationality must be Ugandan"),
        ("address", "Kira\x00", "address contains a character"),
        ("address", "Kira\u202eroad", "address contains a character"),
        ("district", " ", "district must be 2 to 60"),
        ("address", "x" * 201, "address must be 2 to 200"),
        ("occupation", "x", "occupation must be 2 to 100"),
        ("employer", "x" * 151, "employer must be 0 to 150"),
        ("employment_status", "retired", "employment_status must be one of"),
        ("income_source", "lottery", "income_source must be one of"),
        ("monthly_income", "1200000.50", "whole number of shillings"),
        ("monthly_income", "1200000.00", "whole number of shillings"),
        ("monthly_income", "-1", "whole number of shillings"),
        ("monthly_income", "1e6", "whole number of shillings"),
        ("monthly_income", "", "whole number of shillings"),
        ("monthly_income", 1200000, "whole number of shillings"),
        ("monthly_income", "1000000001", "between 0 and 1000000000"),
        ("nationality", None, "nationality must be Ugandan"),
    ],
)
def test_borrower_profile_rules(field: str, value: object, message: str) -> None:
    with pytest.raises(InvalidAccount, match=message):
        BorrowerProfile.parse({**PROFILE, field: value})


def test_profile_income_must_be_ugx() -> None:
    profile = BorrowerProfile.parse(PROFILE)
    with pytest.raises(InvalidAccount, match="UGX"):
        BorrowerProfile(
            nationality=profile.nationality,
            district=profile.district,
            address=profile.address,
            employment_status=profile.employment_status,
            occupation=profile.occupation,
            employer=None,
            income_source=profile.income_source,
            monthly_income=Money(Decimal(100), "USD"),
        )


def test_complete_onboarding_requires_a_profile() -> None:
    with pytest.raises(InvalidAccount, match="profile is required"):
        onboard(account(), profile=None)


def test_a_legacy_onboarding_without_profile_needs_only_the_original_consents() -> None:
    consents = tuple(
        Consent(kind, kind != "marketing", NOW, NOTICES[kind])
        for kind in ("privacy_notice", "credit_reference_check", "marketing")
    )
    legacy = Onboarding("Amina Nakato", "256772123456", consents, NOW)
    assert legacy.profile is None
    with pytest.raises(InvalidAccount, match="accurate_information is required"):
        Onboarding("Amina Nakato", "256772123456", consents, NOW, BorrowerProfile.parse(PROFILE))


def test_re_onboarding_a_legacy_account_adds_profile_and_new_consents() -> None:
    consents = tuple(
        Consent(kind, kind != "marketing", NOW, NOTICES[kind])
        for kind in ("privacy_notice", "credit_reference_check", "marketing")
    )
    target = account(onboarding=Onboarding("Amina Nakato", "256772123456", consents, NOW))
    later = NOW + timedelta(days=1)
    onboard(target, at=later)
    assert target.onboarding is not None and target.onboarding.profile is not None
    assert target.onboarding.completed_at == NOW
    accurate = target.onboarding.consent("accurate_information")
    assert accurate is not None and accurate.recorded_at == later


# --- Email sign-up codes -------------------------------------------------------------------


def coded(code: str = "123456") -> Account:
    target = account(email_verified=False, password_hash=None)
    target.issue_email_code(email_code_digest(target.id, code), NOW)
    return target


def test_an_email_code_lasts_15_minutes() -> None:
    code = EmailCode.issue("d" * 64, NOW)
    assert (code.expires_at, code.attempts) == (NOW + timedelta(minutes=15), 0)
    assert code.usable(NOW + timedelta(minutes=14, seconds=59))
    assert not code.usable(NOW + timedelta(minutes=15))


def test_the_code_digest_is_bound_to_the_account() -> None:
    first, second = uuid4(), uuid4()
    assert email_code_digest(first, "123456") != email_code_digest(second, "123456")
    assert "123456" not in email_code_digest(first, "123456")


def test_a_matching_code_verifies_the_email_and_is_consumed() -> None:
    target = coded()
    assert target.redeem_email_code(email_code_digest(target.id, "123456"), NOW)
    assert target.email_verified and target.email_code is None
    assert not target.redeem_email_code(email_code_digest(target.id, "123456"), NOW)


def test_wrong_guesses_count_and_the_fifth_kills_the_code() -> None:
    target = coded()
    for attempt in range(1, 6):
        assert not target.redeem_email_code(email_code_digest(target.id, "000000"), NOW)
        assert target.email_code is not None and target.email_code.attempts == attempt
    assert not target.redeem_email_code(email_code_digest(target.id, "123456"), NOW)
    assert not target.email_verified
    assert target.email_code is not None and target.email_code.attempts == 5  # dead, not reset


def test_an_expired_code_never_matches_and_costs_no_attempt() -> None:
    target = coded()
    later = NOW + timedelta(minutes=15)
    assert not target.redeem_email_code(email_code_digest(target.id, "123456"), later)
    assert target.email_code is not None and target.email_code.attempts == 0
    assert not target.email_verified


def test_a_new_code_replaces_the_old_one() -> None:
    target = coded("111111")
    target.issue_email_code(email_code_digest(target.id, "222222"), NOW + timedelta(minutes=1))
    assert not target.redeem_email_code(email_code_digest(target.id, "111111"), NOW)
    assert target.redeem_email_code(email_code_digest(target.id, "222222"), NOW)


def test_a_resend_waits_a_minute() -> None:
    code = EmailCode.issue("d" * 64, NOW)
    assert not code.may_resend(NOW + timedelta(seconds=59))
    assert code.may_resend(NOW + timedelta(seconds=60))


def test_verifying_by_link_retires_the_code() -> None:
    target = coded()
    target.verify_email()
    assert target.email_code is None


@pytest.mark.parametrize(("attempts", "digest_"), [(-1, "d" * 64), (6, "d" * 64), (0, "")])
def test_email_code_invariants(attempts: int, digest_: str) -> None:
    with pytest.raises(InvalidAccount):
        EmailCode(digest_, NOW, NOW + timedelta(minutes=15), attempts)


def test_the_first_password_is_set_only_once() -> None:
    target = account(password_hash=None)
    target.set_first_password("hash-1")
    assert target.password_hash == "hash-1"
    with pytest.raises(PasswordAlreadySet):
        target.set_first_password("hash-2")
    assert target.password_hash == "hash-1"


# --- Password recovery codes --------------------------------------------------------------

RESET = CodePurpose.RESET_PASSWORD


def reset_coded(code: str = "123456") -> Account:
    target = account(password_hash="old-hash")
    target.issue_email_code(email_code_digest(target.id, code), NOW, RESET)
    return target


def test_a_recovery_code_lasts_15_minutes_and_keeps_its_purpose() -> None:
    code = EmailCode.issue("d" * 64, NOW, RESET)
    assert (code.purpose, code.expires_at, code.attempts) == (RESET, NOW + timedelta(minutes=15), 0)
    assert EmailCode.issue("d" * 64, NOW).purpose is CodePurpose.VERIFY_EMAIL


def test_a_recovery_code_is_consumed_without_touching_the_password() -> None:
    target = reset_coded()
    assert target.redeem_email_code(email_code_digest(target.id, "123456"), NOW, RESET)
    assert target.email_code is None and target.password_hash == "old-hash"
    assert not target.redeem_email_code(email_code_digest(target.id, "123456"), NOW, RESET)


def test_a_recovery_code_never_redeems_as_a_sign_up_code() -> None:
    target = reset_coded()
    target.email_verified = False
    assert not target.redeem_email_code(email_code_digest(target.id, "123456"), NOW)
    assert not target.email_verified
    assert target.email_code is not None and target.email_code.attempts == 0
    assert target.redeem_email_code(email_code_digest(target.id, "123456"), NOW, RESET)


def test_a_sign_up_code_never_redeems_as_a_recovery_code() -> None:
    target = coded()
    assert not target.redeem_email_code(email_code_digest(target.id, "123456"), NOW, RESET)
    assert target.email_code is not None and target.email_code.attempts == 0
    assert target.redeem_email_code(email_code_digest(target.id, "123456"), NOW)


def test_wrong_recovery_guesses_count_and_the_fifth_kills_the_code() -> None:
    target = reset_coded()
    for attempt in range(1, 6):
        assert not target.redeem_email_code(email_code_digest(target.id, "000000"), NOW, RESET)
        assert target.email_code is not None and target.email_code.attempts == attempt
    assert not target.redeem_email_code(email_code_digest(target.id, "123456"), NOW, RESET)


def test_an_expired_recovery_code_never_matches() -> None:
    target = reset_coded()
    later = NOW + timedelta(minutes=15)
    assert not target.redeem_email_code(email_code_digest(target.id, "123456"), later, RESET)
    assert target.email_code is not None and target.email_code.attempts == 0


def test_a_recovery_code_replaces_a_sign_up_code() -> None:
    target = coded("111111")
    target.issue_email_code(email_code_digest(target.id, "222222"), NOW, RESET)
    assert not target.redeem_email_code(email_code_digest(target.id, "111111"), NOW)


def test_reset_password_replaces_the_hash_and_retires_any_code() -> None:
    target = reset_coded()
    target.reset_password("new-hash")
    assert (target.password_hash, target.email_code) == ("new-hash", None)
    with pytest.raises(InvalidAccount):
        target.reset_password("")


def test_an_email_code_needs_a_known_purpose() -> None:
    with pytest.raises(InvalidAccount):
        EmailCode("d" * 64, NOW, NOW + timedelta(minutes=15), 0, "reset")  # type: ignore[arg-type]


def test_a_reset_token_lasts_15_minutes_and_only_resets() -> None:
    token = VerificationToken.issue("h", uuid4(), NOW, TokenPurpose.RESET_PASSWORD)
    assert token.expires_at == NOW + timedelta(minutes=15)
    assert token.usable(NOW + timedelta(minutes=14), TokenPurpose.RESET_PASSWORD)
    assert not token.usable(NOW + timedelta(minutes=15), TokenPurpose.RESET_PASSWORD)
    assert not token.usable(NOW)  # never a verify-email link
    assert not token.usable(NOW, TokenPurpose.SET_PASSWORD)


# --- Tokens and sessions -------------------------------------------------------------------


def test_verification_token_expires_after_24_hours_and_is_single_use() -> None:
    token = VerificationToken.issue("h", uuid4(), NOW)
    assert token.usable(NOW + timedelta(hours=23, minutes=59))
    assert not token.usable(NOW + timedelta(hours=24))


def test_session_slides_and_expires_after_30_idle_days() -> None:
    session = Session.start("h", uuid4(), NOW)
    assert session.expires_at == NOW + timedelta(days=30)

    assert session.slide(NOW + timedelta(days=10))
    assert session.expires_at == NOW + timedelta(days=40)
    assert not session.slide(NOW + timedelta(days=10, minutes=1))  # no write needed
    assert session.active(NOW + timedelta(days=39))
    assert not session.active(NOW + timedelta(days=40))


def test_revoked_session_is_inactive() -> None:
    session = Session.start("h", uuid4(), NOW)
    session.revoke(NOW)
    assert not session.active(NOW)


@pytest.mark.parametrize("typed", ["Ugandan", " ugandan ", "UG"])
def test_nationality_is_ugandan(typed: str) -> None:
    assert BorrowerProfile.parse({**PROFILE, "nationality": typed}).nationality == "Ugandan"


def test_district_is_stored_upper_case() -> None:
    assert BorrowerProfile.parse({**PROFILE, "district": " kampala "}).district == "KAMPALA"


# --- Password login lockout ----------------------------------------------------------------


def test_fifth_wrong_password_locks_for_fifteen_minutes() -> None:
    target = account()
    for expected in range(1, 5):
        target.record_password_failure(NOW)
        assert target.password_failures == expected
        assert not target.password_locked(NOW)
    target.record_password_failure(NOW)
    assert target.password_failures == 0
    assert target.password_locked(NOW + timedelta(minutes=14, seconds=59))
    assert not target.password_locked(NOW + timedelta(minutes=15))


def test_password_success_clears_failures_and_lockout() -> None:
    target = account()
    for _ in range(4):
        target.record_password_failure(NOW)
    target.record_password_success()
    assert (target.password_failures, target.password_locked_until) == (0, None)
    for _ in range(5):
        target.record_password_failure(NOW)
    assert target.password_locked(NOW)
    target.record_password_success()
    assert (target.password_failures, target.password_locked_until) == (0, None)
    assert not target.password_locked(NOW)


def test_reset_password_clears_password_lockout() -> None:
    target = account()
    for _ in range(5):
        target.record_password_failure(NOW)
    assert target.password_locked(NOW)
    target.reset_password("new-hash")
    assert (target.password_failures, target.password_locked_until) == (0, None)
    assert not target.password_locked(NOW)


def test_set_password_clears_password_lockout() -> None:
    target = account()
    for _ in range(5):
        target.record_password_failure(NOW)
    assert target.password_locked(NOW)
    target.set_password("new-hash", NOW)
    assert (target.password_failures, target.password_locked_until) == (0, None)
    assert not target.password_locked(NOW)
