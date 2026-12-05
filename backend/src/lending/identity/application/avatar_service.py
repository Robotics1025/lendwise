"""The borrower's chosen profile photo (ADR 0021).

Contract: docs/api/mvp-contract.md "Profile photo". Not ID evidence: it is never part of
identity verification and staff views are not audited. Images are re-encoded to a metadata-free
512x512 JPEG and stored through the same encrypting `DocumentStore` as ID documents, a new key
per upload; the blob a change replaces is discarded only after the change commits.
"""

from __future__ import annotations

import hashlib
import logging
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any
from uuid import UUID, uuid4

from lending.identity.application.errors import (
    AccountRequired,
    DocumentUnreadable,
    FileTooLarge,
    UnsupportedImage,
)
from lending.identity.application.ports import (
    AuditEntry,
    DocumentStore,
    ImageSanitizer,
    SanitizedImage,
    UnitOfWork,
)
from lending.identity.domain.account import BORROWER_ROLE, Account
from lending.identity.domain.avatar import AVATAR_MAX_BYTES, Avatar
from lending.identity.domain.verification import detect_image_type
from lending.shared.application.errors import NotFound, PermissionDenied
from lending.shared.application.ports import Clock
from lending.shared.application.security import Actor, Role
from lending.shared.application.serialization import to_primitive

logger = logging.getLogger(__name__)

# The customer readers (customer_service.CUSTOMER_READERS) and admins.
STAFF_READERS = (Role.ADMIN, Role.AUDITOR)


@dataclass(frozen=True, slots=True)
class AvatarView:
    """Contract type `Avatar`: what an upload stored."""

    version: int
    updated_at: str
    width: int
    height: int

    @classmethod
    def of(cls, avatar: Avatar) -> AvatarView:
        return cls(avatar.version, avatar.updated_at.isoformat(), avatar.width, avatar.height)

    def to_dict(self) -> dict[str, Any]:
        return dict(to_primitive(self))


@dataclass(frozen=True, slots=True)
class AvatarContent:
    """A decrypted avatar JPEG and the version it is."""

    data: bytes
    version: int


def _uuid(raw: str) -> UUID | None:
    try:
        return UUID(raw)
    except ValueError:
        return None


class AvatarService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        clock: Clock,
        documents: DocumentStore,
        images: ImageSanitizer,
        new_id: Callable[[], UUID] = uuid4,
    ) -> None:
        self._uow_factory = uow_factory
        self._clock = clock
        self._documents = documents
        self._images = images
        self._new_id = new_id

    # --- Borrower --------------------------------------------------------------------------

    def upload(self, actor: Actor, data: bytes) -> AvatarView:
        if len(data) > AVATAR_MAX_BYTES:
            raise FileTooLarge(f"files may be at most {AVATAR_MAX_BYTES} bytes")
        image_type = detect_image_type(data)
        if image_type is None:
            raise UnsupportedImage("upload a JPEG, PNG or WebP image")
        with self._uow_factory() as uow:
            account = self._borrower(uow, actor)  # fail fast before the expensive decode
        image = self._images.square(data, image_type)
        key = f"{account.id}/{self._new_id()}"
        self._documents.put(key, image.jpeg)
        try:
            avatar, previous = self._save(actor, account.id, key, image)
        except BaseException:
            self._discard(key)
            raise
        if previous is not None:
            self._discard(previous.storage_key)
        return AvatarView.of(avatar)

    def read_mine(self, actor: Actor) -> AvatarContent:
        with self._uow_factory() as uow:
            account = self._borrower(uow, actor)
            avatar = uow.avatars.get(account.id)
        return self._content(avatar)

    def delete(self, actor: Actor) -> None:
        now = self._clock.now()
        with self._uow_factory() as uow:
            account = self._borrower(uow, actor)
            removed = uow.avatars.remove(account.id)
            if removed is None:
                return
            uow.audit.append(
                AuditEntry(
                    now,
                    actor.id,
                    "account.avatar_removed",
                    account.id,
                    {"version": str(removed.version)},
                )
            )
            uow.commit()
        self._discard(removed.storage_key)

    # --- Staff -----------------------------------------------------------------------------

    def read_for_staff(self, actor: Actor, customer_id: str) -> AvatarContent:
        """A borrower's avatar for the console. Not ID evidence, so reads are not audited."""
        if not any(actor.has(role) for role in STAFF_READERS):
            raise PermissionDenied(f"requires one of the roles {[r.value for r in STAFF_READERS]}")
        key = _uuid(customer_id)
        if key is None:
            raise NotFound(f"customer {customer_id} not found")
        with self._uow_factory() as uow:
            account = uow.accounts.get(key)
            if account is None or BORROWER_ROLE not in account.roles:
                raise NotFound(f"customer {customer_id} not found")
            avatar = uow.avatars.get(key)
        return self._content(avatar)

    # --- Internals -------------------------------------------------------------------------

    def _save(
        self, actor: Actor, account_id: UUID, key: str, image: SanitizedImage
    ) -> tuple[Avatar, Avatar | None]:
        now = self._clock.now()
        sha256 = hashlib.sha256(image.jpeg).hexdigest()
        with self._uow_factory() as uow:
            previous = uow.avatars.get(account_id)
            if previous is None:
                avatar = Avatar.first(
                    account_id=account_id,
                    storage_key=key,
                    sha256=sha256,
                    width=image.width,
                    height=image.height,
                    size_bytes=len(image.jpeg),
                    at=now,
                )
            else:
                avatar = previous.replaced(
                    storage_key=key,
                    sha256=sha256,
                    width=image.width,
                    height=image.height,
                    size_bytes=len(image.jpeg),
                    at=now,
                )
            uow.avatars.save(avatar)
            uow.audit.append(
                AuditEntry(
                    now,
                    actor.id,
                    "account.avatar_updated",
                    account_id,
                    {"version": str(avatar.version), "sha256": sha256},
                )
            )
            uow.commit()
        return avatar, previous

    def _content(self, avatar: Avatar | None) -> AvatarContent:
        if avatar is None:
            raise NotFound("no profile photo")
        data = self._documents.get(avatar.storage_key)
        if data is None:
            raise NotFound("the profile photo is no longer stored")
        if hashlib.sha256(data).hexdigest() != avatar.sha256:
            raise DocumentUnreadable("the stored profile photo failed its integrity check")
        return AvatarContent(data=data, version=avatar.version)

    @staticmethod
    def _borrower(uow: UnitOfWork, actor: Actor) -> Account:
        """The caller's own account: a borrower, or a staff member for the console (ADR 0036)."""
        if not actor.roles & {Role.BORROWER, Role.ADMIN, Role.AUDITOR}:
            raise AccountRequired("profile photos need a signed-in account")
        key = _uuid(actor.id)
        account = None if key is None else uow.accounts.get(key)
        if account is None:
            raise AccountRequired("sign in with your account first")
        return account

    def _discard(self, key: str) -> None:
        try:
            self._documents.delete(key)
        except Exception:
            logger.exception("could not delete stored profile photo %s", key)
