# ruff: noqa: F811 - fixtures imported from test_verification_service are used as parameters
"""Identity publishes its decisions and referrals through an outbox (ADR 0012).

Events are written in the same transaction as the decision or the new account, and read by
other contexts through the store's read-only `outbox_feed()`.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import timedelta
from typing import Any

import pytest

from lending.identity.application.ports import Assessment, SubmittedIdentity, UnitOfWork
from lending.identity.application.service import IdentityService
from lending.identity.application.settings import KycSettings
from lending.identity.application.verification_service import IdentityVerificationService
from lending.identity.domain.verification import ReviewOutcome
from lending.identity.infrastructure.fake_sms import InMemoryPhoneTokenVerifier
from lending.identity.infrastructure.images import PillowImageSanitizer
from lending.identity.infrastructure.mail import InMemoryEmailSender
from lending.shared.application.outbox import OutboxRecord
from lending.shared.application.security import Actor
from tests.integration.identity.conftest import fast_hasher, settings
from tests.integration.identity.test_verification_service import (  # noqa: F401 - fixtures
    OFFICER,
    borrower,
    decide,
    fill,
    kyc,
    new_borrower,
    raw_store,
    submitted,
)
from tests.support import FixedClock
from tests.support_kyc import encrypted_memory_store, review_codes


def events(uow_factory: Callable[[], UnitOfWork]) -> list[OutboxRecord]:
    store: Any = getattr(uow_factory, "__self__")  # noqa: B009 - the bound method's store
    return store.outbox_feed().after(0, 100)


def decisions(uow_factory: Callable[[], UnitOfWork]) -> list[OutboxRecord]:
    return [e for e in events(uow_factory) if e.event_type != "IdentitySubmitted"]


def test_sending_the_id_publishes_identity_submitted_once(
    identity_uow: Callable[[], UnitOfWork],
    kyc: IdentityVerificationService,
    borrower: Actor,
) -> None:
    submitted(kyc, borrower)
    [event] = events(identity_uow)
    assert event.event_type == "IdentitySubmitted"
    assert event.payload["account_id"] == borrower.id


def test_a_verification_publishes_identity_verified(
    identity_uow: Callable[[], UnitOfWork],
    kyc: IdentityVerificationService,
    borrower: Actor,
) -> None:
    submitted(kyc, borrower)
    assert decisions(identity_uow) == []
    decide(kyc, borrower)
    decide(kyc, borrower)  # an idempotent replay publishes nothing more
    [event] = decisions(identity_uow)
    assert event.event_type == "IdentityVerified"
    assert event.payload["account_id"] == borrower.id
    assert event.payload["reason_code"] == "ID_OK"
    assert "note" not in event.payload  # the reviewer's note never leaves staff


def test_a_rejection_publishes_the_borrower_facing_reason(
    identity_uow: Callable[[], UnitOfWork],
    kyc: IdentityVerificationService,
    borrower: Actor,
) -> None:
    submitted(kyc, borrower)
    decide(kyc, borrower, outcome="reject", code="ID_UNREADABLE")
    [event] = decisions(identity_uow)
    assert event.event_type == "IdentityRejected"
    assert event.payload["reason_text"].startswith("We could not read your ID photos")
    assert "Officer note" not in str(event.payload)


class AutoRejecter:
    def assess(self, identity: SubmittedIdentity) -> Assessment | None:
        return Assessment(ReviewOutcome.REJECT, "ID_DETAILS_MISMATCH", "no match", "test")


def test_an_automatic_decision_publishes_too(
    identity_uow: Callable[[], UnitOfWork], clock: FixedClock, borrower: Actor
) -> None:
    kyc = IdentityVerificationService(
        uow_factory=identity_uow,
        clock=clock,
        documents=encrypted_memory_store()[0],
        images=PillowImageSanitizer(),
        verifier=AutoRejecter(),
        reason_codes=review_codes(),
        settings=KycSettings(),
    )
    fill(kyc, borrower)
    assert kyc.submit(borrower).status == "rejected"
    assert [e.event_type for e in decisions(identity_uow)] == ["IdentityRejected"]


@pytest.fixture
def phones(identity_uow: Callable[[], UnitOfWork], clock: FixedClock) -> IdentityService:
    return IdentityService(
        uow_factory=identity_uow,
        clock=clock,
        hasher=fast_hasher(),
        email=InMemoryEmailSender(),
        settings=settings(),
        google=None,
        phone=InMemoryPhoneTokenVerifier(),
    )


def test_a_friend_joining_with_my_invite_code_publishes_referral_joined(
    identity_uow: Callable[[], UnitOfWork], phones: IdentityService
) -> None:
    import pytest

    from lending.identity.application.errors import InvalidReferralCode

    me = phones.phone_sign_in("dev-sms:+256772123456", "4071")
    me_id = phones.resolve(me.token)
    assert me_id is not None
    my_code = phones.my_referrals(me_id).invite_code
    assert my_code is not None and my_code.startswith("LW-")
    phones.phone_sign_in("dev-sms:+256701000001", "4071", referral_code=my_code)
    with pytest.raises(InvalidReferralCode):
        phones.phone_sign_in("dev-sms:+256701000002", "4071", referral_code="LW-ZZZZZZ")
    phones.phone_sign_in("dev-sms:+256701000001", "4071", referral_code=my_code)  # again
    [event] = events(identity_uow)
    assert event.event_type == "ReferralJoined"
    assert event.payload["referrer_id"] == me_id.id
    assert event.payload["friend_id"] != me_id.id


def test_contact_contract(
    kyc: IdentityVerificationService, identity_uow: Callable[[], UnitOfWork], clock: FixedClock
) -> None:
    borrower = new_borrower(identity_uow, clock)
    contact = kyc.borrower_contact(borrower.id)
    assert contact is not None
    assert contact.email == "amina@example.com"
    assert contact.phone == "256772123456"  # the onboarding number when no sign-in phone
    assert contact.marketing_opt_in is False
    assert kyc.borrower_contact("nope") is None
    assert kyc.borrower_contact(OFFICER.id) is None


def test_unfinished_sign_ups_contract(
    kyc: IdentityVerificationService, identity_uow: Callable[[], UnitOfWork], clock: FixedClock
) -> None:
    """Borrowers who signed up in the window and have not sent their ID (ADR 0012 reminders)."""
    done = new_borrower(identity_uow, clock, "done@example.com")
    submitted(kyc, done)
    waiting = new_borrower(identity_uow, clock, "waiting@example.com")
    started = new_borrower(identity_uow, clock, "started@example.com", onboard=False)
    now = clock.now()
    found = kyc.unfinished_signups(now - timedelta(days=1), now + timedelta(seconds=1))
    assert {s.account_id for s in found} == {waiting.id, started.id}
    assert all(s.signed_up_at == now for s in found)
    assert kyc.unfinished_signups(now + timedelta(seconds=1), now + timedelta(days=1)) == []
