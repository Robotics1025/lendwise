"""The borrower's chosen profile photo (ADR 0021).

An avatar is a picture the borrower picks and may change at any time. It is never ID evidence:
the identity `profile_photo` document (ADR 0008) is a different thing with different rules.
Only metadata lives here; the image is an encrypted blob in the document store under
`storage_key` (`<account uuid>/<uuid>`, a new key per upload).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, replace
from datetime import datetime
from uuid import UUID

from lending.shared.domain.model import DomainError, require_utc

AVATAR_MAX_BYTES = 5 * 1024 * 1024
AVATAR_MIN_SHORT_SIDE_PX = 128
AVATAR_SIDE_PX = 512  # stored as a square JPEG of this size

_SHA256 = re.compile(r"[0-9a-f]{64}")


class InvalidAvatar(DomainError):
    pass


@dataclass(frozen=True, slots=True)
class Avatar:
    account_id: UUID
    storage_key: str
    sha256: str
    width: int
    height: int
    size_bytes: int
    version: int
    updated_at: datetime

    def __post_init__(self) -> None:
        if not self.storage_key.startswith(f"{self.account_id}/"):
            raise InvalidAvatar("the avatar's storage key must belong to its account")
        if not _SHA256.fullmatch(self.sha256):
            raise InvalidAvatar("sha256 must be 64 lower-case hex characters")
        if self.width < 1 or self.height < 1 or self.size_bytes < 1:
            raise InvalidAvatar("an avatar has a positive size")
        if self.version < 1:
            raise InvalidAvatar("an avatar's version starts at 1")
        object.__setattr__(self, "updated_at", require_utc(self.updated_at, "updated_at"))

    @classmethod
    def first(
        cls,
        *,
        account_id: UUID,
        storage_key: str,
        sha256: str,
        width: int,
        height: int,
        size_bytes: int,
        at: datetime,
    ) -> Avatar:
        return cls(account_id, storage_key, sha256, width, height, size_bytes, 1, at)

    def replaced(
        self,
        *,
        storage_key: str,
        sha256: str,
        width: int,
        height: int,
        size_bytes: int,
        at: datetime,
    ) -> Avatar:
        """The next version: a new image under a new key."""
        return replace(
            self,
            storage_key=storage_key,
            sha256=sha256,
            width=width,
            height=height,
            size_bytes=size_bytes,
            version=self.version + 1,
            updated_at=at,
        )
