from __future__ import annotations

from datetime import date
from uuid import uuid4

import pytest

from lending.identity.application.ports import SubmittedIdentity
from lending.identity.domain.verification import ReviewOutcome
from lending.identity.infrastructure.verifiers import AllowlistVerifier, ManualReviewVerifier
from lending.main import identity_verifier_from_env


def identity(phone: str | None) -> SubmittedIdentity:
    return SubmittedIdentity(
        account_id=uuid4(),
        full_name="Ruth Atim",
        nin="CF93102102ABCD",
        card_number="012345678",
        date_of_birth=date(1993, 10, 21),
        login_phone=phone,
    )


def test_listed_test_number_is_verified_and_others_go_to_staff() -> None:
    v = AllowlistVerifier(frozenset({"+256700000001"}), ManualReviewVerifier())
    done = v.assess(identity("+256700000001"))
    assert done is not None and done.outcome is ReviewOutcome.VERIFY
    assert done.reason_code == "ID_OK" and done.verifier == "test-numbers"
    assert v.assess(identity("+256772123456")) is None
    assert v.assess(identity(None)) is None


def test_setting_only_accepts_uganda_mobile_numbers(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("KYC_AUTO_REVIEW", raising=False)
    monkeypatch.setenv("KYC_TEST_AUTO_APPROVE", "+256700000001, +256701648706")
    assert isinstance(identity_verifier_from_env(), AllowlistVerifier)
    monkeypatch.setenv("KYC_TEST_AUTO_APPROVE", "everyone")
    with pytest.raises(RuntimeError):
        identity_verifier_from_env()
    monkeypatch.setenv("KYC_TEST_AUTO_APPROVE", "")
    assert isinstance(identity_verifier_from_env(), ManualReviewVerifier)
