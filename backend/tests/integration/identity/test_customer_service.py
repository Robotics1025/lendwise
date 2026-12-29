"""Staff customer reads (Customer 360) and the audit log, on memory and PostgreSQL.

Every person and number here is a test fixture.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest

from lending.identity.application.customer_service import CustomerService
from lending.identity.application.ports import AuditEntry, UnitOfWork
from lending.identity.domain.account import CONSENT_KINDS, Account, BorrowerProfile
from lending.identity.domain.verification import (
    IdentityDetails,
    IdentityStatus,
    IdentityVerification,
    Review,
    ReviewOutcome,
)
from lending.shared.application.errors import InvalidRequest, NotFound, PermissionDenied
from lending.shared.application.security import Actor, Role
from tests.support import FixedClock

T0 = datetime(2026, 10, 1, 8, 0, tzinfo=UTC)
AMY = UUID("00000000-0000-4000-8000-0000000000a1")
BOB = UUID("00000000-0000-4000-8000-0000000000b2")
CAT = UUID("00000000-0000-4000-8000-0000000000c3")
STAFF = UUID("00000000-0000-4000-8000-0000000000d4")
AMY_PHONE = "+256772123456"
OFFICER = Actor("officer-1", frozenset({Role.ADMIN}))
OPS = Actor("ops-1", frozenset({Role.ADMIN}))
AUDITOR = Actor("auditor-1", frozenset({Role.AUDITOR}))
ADMIN = Actor("admin-1", frozenset({Role.ADMIN}))
CREDIT = Actor("cm-1", frozenset({Role.ADMIN}))
PRODUCT = Actor("pm-1", frozenset({Role.ADMIN}))
BORROWER = Actor(str(AMY), frozenset({Role.BORROWER}))


def onboard(account: Account, name: str, at: datetime, *, marketing: bool = False) -> None:
    account.complete_onboarding(
        full_name=name,
        mobile_money_number=account.login_phone.removeprefix("+") if account.login_phone else "",
        consents={kind: kind != "marketing" or marketing for kind in CONSENT_KINDS},
        notice_versions={kind: "2026-09" for kind in CONSENT_KINDS},
        profile=BorrowerProfile(
            nationality="Ugandan",
            district="Kampala",
            address="Ntinda",
            employment_status=None,
            occupation=None,
            employer=None,
            income_source=None,
            monthly_income=None,
        ),
        at=at,
    )


def seed(uow_factory: Callable[[], UnitOfWork]) -> None:
    """Amy (verified, NIN ending 678A), Bob (invited by Amy), Cat (no onboarding), one staff."""
    with uow_factory() as uow:
        amy = Account.register_with_phone(id=AMY, phone=AMY_PHONE, pin_hash="x", at=T0)
        onboard(amy, "Amy Nakato", T0)
        assert amy.invite_code is not None
        bob = Account.register_with_phone(
            id=BOB,
            phone="+256701000222",
            pin_hash="x",
            at=T0 + timedelta(days=1),
            referral_code=amy.invite_code,
        )
        onboard(bob, "Bob Okello", T0 + timedelta(days=1), marketing=True)
        cat = Account.register_with_phone(
            id=CAT, phone="+256703000333", pin_hash="x", at=T0 + timedelta(days=2)
        )
        staff = Account.invite_staff(
            id=STAFF,
            email="officer@lendwise.test",
            full_name="Olive Officer",
            roles=frozenset({"admin"}),
            at=T0,
        )
        for account in (amy, bob, cat, staff):
            uow.accounts.add(account)
        uow.verifications.add(
            IdentityVerification(
                AMY,
                status=IdentityStatus.VERIFIED,
                details=IdentityDetails("CF90012345678A", "012345678", T0.date().replace(1990)),
                submitted_at=T0 + timedelta(hours=1),
                review=Review(
                    ReviewOutcome.VERIFY, "ID_OK", "", "officer-1", T0 + timedelta(hours=2)
                ),
            )
        )
        for hours, action in ((1, "identity.submitted"), (2, "identity.verified")):
            uow.audit.append(AuditEntry(T0 + timedelta(hours=hours), "x", action, AMY))
        uow.audit.append(AuditEntry(T0, "admin-1", "staff.invited", STAFF, {"roles": "a"}))
        uow.commit()


@pytest.fixture
def service(identity_uow: Callable[[], UnitOfWork]) -> CustomerService:
    seed(identity_uow)
    return CustomerService(uow_factory=identity_uow, clock=FixedClock(T0))


def ids(page: object) -> list[str]:
    return [item.id for item in page.items]  # type: ignore[attr-defined]


def test_customers_are_borrowers_newest_first_with_masked_phones(
    service: CustomerService,
) -> None:
    page = service.list_customers(AUDITOR)
    assert ids(page) == [str(CAT), str(BOB), str(AMY)] and page.next_cursor is None
    cat, _, amy = page.items
    assert amy.full_name == "Amy Nakato" and amy.identity_status == "verified"
    assert amy.phone == "*" * 10 + "456" and amy.created_at == T0.isoformat()
    assert cat.full_name is None and cat.identity_status == "not_started"
    assert service.list_customers(OPS).items[2].phone == AMY_PHONE


def test_customers_page_with_a_cursor(service: CustomerService) -> None:
    first = service.list_customers(AUDITOR, limit=2)
    assert ids(first) == [str(CAT), str(BOB)] and first.next_cursor is not None
    rest = service.list_customers(AUDITOR, limit=2, cursor=first.next_cursor)
    assert ids(rest) == [str(AMY)] and rest.next_cursor is None
    with pytest.raises(InvalidRequest):
        service.list_customers(AUDITOR, cursor="not a cursor")
    with pytest.raises(InvalidRequest):
        service.list_customers(AUDITOR, limit=0)


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("nakato", [AMY]),
        ("BOB ok", [BOB]),
        ("0772123456", [AMY]),
        ("+256 701 000 222", [BOB]),
        ("333", [CAT]),
        ("678a", [AMY]),
        ("officer", []),  # staff are never customers
        ("zzz", []),
        ("   ", [CAT, BOB, AMY]),
        ("50%_", []),
    ],
)
def test_customers_search_by_name_phone_and_nin_ending(
    service: CustomerService, query: str, expected: list[UUID]
) -> None:
    assert ids(service.list_customers(CREDIT, query=query)) == [str(i) for i in expected]


def test_customer_360_shows_profile_identity_consents_and_referrals(
    service: CustomerService,
) -> None:
    amy = service.get_customer(AUDITOR, str(AMY))
    assert amy.full_name == "Amy Nakato" and amy.sign_in_phone == "*" * 10 + "456"
    assert amy.mobile_money_number == "*" * 9 + "456"
    assert amy.identity.status == "verified" and amy.identity.nin_masked == "**********678A"
    assert amy.identity.decided_by == "officer-1" and amy.identity.reason_code == "ID_OK"
    assert [h.action for h in amy.identity_history] == ["identity.verified", "identity.submitted"]
    assert {c.kind: (c.granted, c.notice_version) for c in amy.consents}["marketing"] == (
        False,
        "2026-09",
    )
    assert amy.profile is not None and amy.profile.district == "Kampala"
    assert amy.invite_code is not None and amy.invite_code.startswith("LW-")
    assert [f.id for f in amy.referred] == [str(BOB)] and amy.referred[0].phone.endswith("222")
    bob = service.get_customer(OPS, str(BOB))
    assert bob.referral_code_used == amy.invite_code and bob.marketing_opt_in is True
    assert bob.sign_in_phone == "+256701000222" and bob.identity.status == "not_started"
    cat = service.get_customer(OFFICER, str(CAT))
    assert cat.consents == () and cat.profile is None and cat.onboarding_completed_at is None


def test_staff_accounts_and_unknown_ids_are_not_customers(service: CustomerService) -> None:
    for missing in (str(STAFF), "00000000-0000-4000-8000-00000000ffff", "nope"):
        with pytest.raises(NotFound):
            service.get_customer(OFFICER, missing)


def test_the_audit_log_is_newest_first_filterable_and_paged(service: CustomerService) -> None:
    everything = service.audit_log(AUDITOR)
    assert [e.action for e in everything.items] == [
        "staff.invited",
        "identity.verified",
        "identity.submitted",
    ]
    assert everything.items[0].detail == {"roles": "a"}
    amy = service.audit_log(ADMIN, account_id=str(AMY), limit=1)
    assert [e.action for e in amy.items] == ["identity.verified"] and amy.next_cursor
    rest = service.audit_log(CREDIT, account_id=str(AMY), cursor=amy.next_cursor)
    assert [e.action for e in rest.items] == ["identity.submitted"] and rest.next_cursor is None
    with pytest.raises(InvalidRequest):
        service.audit_log(AUDITOR, account_id="nope")
    with pytest.raises(InvalidRequest):
        service.audit_log(AUDITOR, cursor="bm9wZQ==")


@pytest.mark.parametrize("actor", [BORROWER])
def test_customer_reads_need_a_customer_reading_role(
    service: CustomerService, actor: Actor
) -> None:
    with pytest.raises(PermissionDenied):
        service.list_customers(actor)
    with pytest.raises(PermissionDenied):
        service.get_customer(actor, str(AMY))


@pytest.mark.parametrize("actor", [BORROWER])
def test_the_audit_log_is_for_staff(service: CustomerService, actor: Actor) -> None:
    with pytest.raises(PermissionDenied):
        service.audit_log(actor)


def test_activation_follow_ups_keep_the_latest_outcome_per_borrower(
    service: CustomerService,
) -> None:
    assert service.follow_ups(AUDITOR).items == ()
    service.record_follow_up(ADMIN, str(AMY), "no_answer")
    service.record_follow_up(OPS, str(BOB), "needs_help")
    latest = service.record_follow_up(ADMIN, str(AMY), "contacted")
    assert (latest.customer_id, latest.outcome, latest.recorded_by) == (
        str(AMY),
        "contacted",
        "admin-1",
    )
    outcomes = {f.customer_id: f.outcome for f in service.follow_ups(AUDITOR).items}
    assert outcomes == {str(AMY): "contacted", str(BOB): "needs_help"}
    history = service.audit_log(AUDITOR, account_id=str(AMY)).items
    assert [e.action for e in history][:2] == ["activation.follow_up"] * 2


def test_follow_ups_reject_unknown_outcomes_and_non_borrowers(service: CustomerService) -> None:
    with pytest.raises(InvalidRequest):
        service.record_follow_up(ADMIN, str(AMY), "maybe")
    with pytest.raises(NotFound):
        service.record_follow_up(ADMIN, str(STAFF), "contacted")
    with pytest.raises(NotFound):
        service.record_follow_up(ADMIN, "not-an-id", "contacted")


@pytest.mark.parametrize("actor", [AUDITOR, BORROWER])
def test_only_admins_record_follow_ups(service: CustomerService, actor: Actor) -> None:
    with pytest.raises(PermissionDenied):
        service.record_follow_up(actor, str(AMY), "contacted")


def test_borrowers_cannot_read_follow_ups(service: CustomerService) -> None:
    with pytest.raises(PermissionDenied):
        service.follow_ups(BORROWER)
