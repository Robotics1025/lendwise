"""The borrower's profile photo through the avatar service (ADR 0021), in memory and PostgreSQL."""

from __future__ import annotations

import hashlib
import io
from collections.abc import Callable
from datetime import timedelta
from uuid import UUID, uuid4

import pytest
from PIL import Image

from lending.identity.application.avatar_service import AvatarService
from lending.identity.application.customer_service import CustomerService
from lending.identity.application.errors import (
    AccountRequired,
    DocumentUnreadable,
    FileTooLarge,
    ImageTooSmall,
    UnsupportedImage,
)
from lending.identity.application.ports import UnitOfWork
from lending.identity.application.service import IdentityService
from lending.identity.domain.account import Account
from lending.identity.domain.avatar import AVATAR_MAX_BYTES
from lending.identity.infrastructure.documents import InMemoryDocumentStore
from lending.identity.infrastructure.images import PillowImageSanitizer
from lending.shared.application.errors import Conflict, NotFound, PermissionDenied
from lending.shared.application.security import Actor, Role
from tests.support import FixedClock
from tests.support_kyc import encrypted_memory_store, image_bytes


def borrower(uow_factory: Callable[[], UnitOfWork], clock: FixedClock) -> Actor:
    account = Account(
        id=uuid4(),
        email=None,
        email_verified=False,
        roles=frozenset({"borrower"}),
        created_at=clock.now(),
        login_phone=f"+2567721{uuid4().int % 100000:05d}",
    )
    with uow_factory() as uow:
        uow.accounts.add(account)
        uow.commit()
    return Actor(str(account.id), frozenset({Role.BORROWER}))


@pytest.fixture
def stores() -> tuple[object, InMemoryDocumentStore]:
    return encrypted_memory_store()


@pytest.fixture
def raw(stores: tuple[object, InMemoryDocumentStore]) -> InMemoryDocumentStore:
    return stores[1]


@pytest.fixture
def service(
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
    stores: tuple[object, InMemoryDocumentStore],
) -> AvatarService:
    return AvatarService(
        uow_factory=identity_uow,
        clock=clock,
        documents=stores[0],  # type: ignore[arg-type]
        images=PillowImageSanitizer(),
    )


@pytest.fixture
def me(identity_uow: Callable[[], UnitOfWork], clock: FixedClock) -> Actor:
    return borrower(identity_uow, clock)


def test_upload_stores_a_512_square_jpeg_as_version_one(
    service: AvatarService, me: Actor, raw: InMemoryDocumentStore, clock: FixedClock
) -> None:
    view = service.upload(me, image_bytes("PNG", (800, 600)))
    assert (view.version, view.width, view.height) == (1, 512, 512)
    assert view.updated_at == clock.now().isoformat()
    content = service.read_mine(me)
    assert content.version == 1
    assert Image.open(io.BytesIO(content.data)).size == (512, 512)
    # Stored encrypted: the raw blob is not the JPEG.
    [blob] = raw.blobs.values()
    assert blob != content.data and not blob.startswith(b"\xff\xd8")


def test_replacing_bumps_the_version_and_discards_the_old_blob(
    service: AvatarService, me: Actor, raw: InMemoryDocumentStore, clock: FixedClock
) -> None:
    service.upload(me, image_bytes())
    [first_key] = raw.blobs
    clock.current += timedelta(minutes=1)
    view = service.upload(me, image_bytes("WEBP", (300, 300)))
    assert view.version == 2
    assert first_key not in raw.blobs and len(raw.blobs) == 1


def test_delete_removes_the_metadata_and_the_blob(
    service: AvatarService, me: Actor, raw: InMemoryDocumentStore
) -> None:
    service.upload(me, image_bytes())
    service.delete(me)
    assert raw.blobs == {}
    with pytest.raises(NotFound):
        service.read_mine(me)
    service.delete(me)  # deleting nothing is fine


def test_a_new_upload_after_delete_starts_again_at_version_one(
    service: AvatarService, me: Actor
) -> None:
    service.upload(me, image_bytes())
    service.delete(me)
    assert service.upload(me, image_bytes()).version == 1


def test_no_avatar_reads_as_not_found(service: AvatarService, me: Actor) -> None:
    with pytest.raises(NotFound):
        service.read_mine(me)


def test_upload_rules(service: AvatarService, me: Actor, raw: InMemoryDocumentStore) -> None:
    with pytest.raises(FileTooLarge):
        service.upload(me, b"\xff\xd8\xff" + b"0" * AVATAR_MAX_BYTES)
    with pytest.raises(UnsupportedImage):
        service.upload(me, b"%PDF-1.7 not an image")
    with pytest.raises(UnsupportedImage):
        service.upload(me, b"\xff\xd8\xff garbage")
    with pytest.raises(ImageTooSmall):
        service.upload(me, image_bytes("JPEG", (127, 400)))
    assert raw.blobs == {}


def test_staff_accounts_have_their_own_avatar(
    service: AvatarService, identity_uow: Callable[[], UnitOfWork], clock: FixedClock
) -> None:
    account = Account(
        id=uuid4(),
        email="staff@lendwise.test",
        email_verified=True,
        roles=frozenset({"auditor"}),
        created_at=clock.now(),
    )
    with identity_uow() as uow:
        uow.accounts.add(account)
        uow.commit()
    staff = Actor(str(account.id), frozenset({Role.AUDITOR}))
    assert service.upload(staff, image_bytes()).version == 1
    assert service.read_mine(staff).version == 1
    service.delete(staff)


def test_avatars_need_a_real_account(service: AvatarService) -> None:
    officer = Actor("officer-1", frozenset({Role.ADMIN}))
    with pytest.raises(AccountRequired):
        service.upload(officer, image_bytes())
    ghost = Actor(str(uuid4()), frozenset({Role.BORROWER}))
    with pytest.raises(AccountRequired):
        service.read_mine(ghost)


def test_uploads_and_deletes_are_audited_with_the_hash(
    service: AvatarService, me: Actor, identity_uow: Callable[[], UnitOfWork]
) -> None:
    service.upload(me, image_bytes())
    data = service.read_mine(me).data
    service.delete(me)
    with identity_uow() as uow:
        entries = uow.audit.for_account(UUID(me.id))
    actions = [(e.action, e.actor_id) for e in entries]
    assert actions == [
        ("account.avatar_updated", me.id),
        ("account.avatar_removed", me.id),
    ]
    assert entries[0].detail == {"version": "1", "sha256": hashlib.sha256(data).hexdigest()}


@pytest.mark.parametrize("role", [Role.ADMIN, Role.ADMIN, Role.ADMIN, Role.AUDITOR, Role.ADMIN])
def test_customer_readers_and_admins_see_a_borrowers_avatar(
    service: AvatarService, me: Actor, role: Role
) -> None:
    service.upload(me, image_bytes())
    staff = Actor("staff-1", frozenset({role}))
    content = service.read_for_staff(staff, me.id)
    assert content.data == service.read_mine(me).data and content.version == 1


@pytest.mark.parametrize("role", [Role.BORROWER])
def test_other_roles_cannot_read_a_customers_avatar(
    service: AvatarService, me: Actor, role: Role
) -> None:
    service.upload(me, image_bytes())
    with pytest.raises(PermissionDenied):
        service.read_for_staff(Actor(str(uuid4()), frozenset({role})), me.id)


def test_unknown_customers_and_missing_avatars_are_not_found(
    service: AvatarService, me: Actor
) -> None:
    officer = Actor("officer-1", frozenset({Role.ADMIN}))
    for customer_id in ("not-a-uuid", str(uuid4()), me.id):
        with pytest.raises(NotFound):
            service.read_for_staff(officer, customer_id)


def test_a_tampered_blob_fails_its_integrity_check(
    identity_uow: Callable[[], UnitOfWork], clock: FixedClock, me: Actor
) -> None:
    plain = InMemoryDocumentStore()
    service = AvatarService(
        uow_factory=identity_uow, clock=clock, documents=plain, images=PillowImageSanitizer()
    )
    service.upload(me, image_bytes())
    [key] = plain.blobs
    plain.blobs[key] = image_bytes()
    with pytest.raises(DocumentUnreadable):
        service.read_mine(me)


def test_the_new_blob_is_discarded_when_the_commit_fails(
    service: AvatarService, me: Actor, raw: InMemoryDocumentStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken(*args: object, **kwargs: object) -> None:
        raise RuntimeError("database went away")

    monkeypatch.setattr(service, "_save", broken)
    with pytest.raises(RuntimeError):
        service.upload(me, image_bytes())
    assert raw.blobs == {}


def test_me_and_the_customer_view_carry_the_avatar_version(
    service: AvatarService,
    me: Actor,
    identity: IdentityService,
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
) -> None:
    officer = Actor("officer-1", frozenset({Role.ADMIN}))
    customers = CustomerService(uow_factory=identity_uow, clock=clock)
    assert identity.me(me).avatar_version is None
    assert customers.get_customer(officer, me.id).avatar_version is None
    service.upload(me, image_bytes())
    service.upload(me, image_bytes())
    assert identity.me(me).avatar_version == 2
    assert customers.get_customer(officer, me.id).avatar_version == 2
    service.delete(me)
    assert identity.me(me).avatar_version is None


def test_a_stale_replace_is_a_conflict(
    service: AvatarService, me: Actor, identity_uow: Callable[[], UnitOfWork], clock: FixedClock
) -> None:
    service.upload(me, image_bytes())
    with identity_uow() as uow:
        stale = uow.avatars.get(UUID(me.id))
    assert stale is not None
    service.upload(me, image_bytes())  # now version 2
    racing = stale.replaced(
        storage_key=f"{me.id}/{uuid4()}",
        sha256="c" * 64,
        width=512,
        height=512,
        size_bytes=10,
        at=clock.now(),
    )
    with pytest.raises(Conflict), identity_uow() as uow:
        uow.avatars.save(racing)
        uow.commit()
    with pytest.raises(Conflict), identity_uow() as uow:
        uow.avatars.save(stale)  # a second "first" upload
        uow.commit()
