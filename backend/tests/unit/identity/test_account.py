"""Task B8 domain rules: email, password policy, Google linking, onboarding, sessions, tokens."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from lending.identity.domain.account import (
    Account,
    InvalidAccount,
    Session,
    VerificationToken,
    check_password_policy,
    digest,
    normalise_email,
)

NOW = datetime(2026, 10, 26, 9, 0, tzinfo=UTC)
NOTICES = {
    "privacy_notice": "privacy-v1",
    "credit_reference_check": "crb-v1",
    "marketing": "marketing-v1",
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
        "consents": {"privacy_notice": True, "credit_reference_check": True, "marketing": False},
        "notice_versions": NOTICES,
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


@pytest.mark.parametrize("kind", ["privacy_notice", "credit_reference_check"])
def test_required_consents_must_be_given(kind: str) -> None:
    consents = {"privacy_notice": True, "credit_reference_check": True, "marketing": True}
    consents[kind] = False
    with pytest.raises(InvalidAccount, match=kind):
        onboard(account(), consents=consents)


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("full_name", "A"),
        ("full_name", "x" * 101),
        ("mobile_money_number", "0772123456"),
        ("mobile_money_number", "25677212345"),
    ],
)
def test_onboarding_profile_rules(field: str, value: str) -> None:
    with pytest.raises(InvalidAccount, match=field):
        onboard(account(), **{field: value})


def test_resubmitting_keeps_first_consent_timestamps_and_records_marketing_change() -> None:
    target = account()
    onboard(target)
    later = NOW + timedelta(days=2)

    onboard(
        target,
        at=later,
        full_name="Amina N.",
        consents={"privacy_notice": True, "credit_reference_check": True, "marketing": True},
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
