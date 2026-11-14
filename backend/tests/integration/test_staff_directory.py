"""The composition root serves origination's staff directory from identity accounts."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import uuid4

from lending.identity.domain.account import Account
from lending.identity.infrastructure.in_memory import InMemoryIdentityStore
from lending.main import AccountStaffDirectory

AT = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)


def staff(store: InMemoryIdentityStore, roles: set[str], *, active: bool = True) -> str:
    account = Account.invite_staff(
        id=uuid4(),
        email=f"{uuid4().hex[:8]}@example.test",
        full_name="Test Staff",
        roles=frozenset(roles),
        at=AT,
    )
    if not active:
        account.deactivate()
    with store.unit_of_work() as uow:
        uow.accounts.add(account)
        uow.commit()
    return str(account.id)


def test_a_staff_account_is_reported_with_roles_and_active_flag() -> None:
    store = InMemoryIdentityStore()
    directory = AccountStaffDirectory(store.unit_of_work)
    officer = staff(store, {"loan_officer"})
    gone = staff(store, {"credit_manager"}, active=False)

    found = directory.get(officer)
    assert found is not None and found.active and found.roles == frozenset({"loan_officer"})
    off = directory.get(gone)
    assert off is not None and not off.active


def test_unknown_or_non_uuid_ids_are_not_staff_without_dev_headers() -> None:
    directory = AccountStaffDirectory(InMemoryIdentityStore().unit_of_work)
    assert directory.get(str(uuid4())) is None
    assert directory.get("officer-1") is None


def test_dev_headers_trust_header_claimed_ids_but_still_look_up_real_ones() -> None:
    directory = AccountStaffDirectory(InMemoryIdentityStore().unit_of_work, dev_headers=True)
    claimed = directory.get("officer-1")
    assert claimed is not None and "loan_officer" in claimed.roles
    assert directory.get(str(uuid4())) is None
