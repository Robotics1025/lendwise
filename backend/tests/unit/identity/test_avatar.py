"""The borrower's chosen profile photo (ADR 0021): metadata rules, never ID evidence."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest

from lending.identity.domain.avatar import (
    AVATAR_MAX_BYTES,
    AVATAR_MIN_SHORT_SIDE_PX,
    AVATAR_SIDE_PX,
    Avatar,
    InvalidAvatar,
)
from lending.shared.domain.model import DomainError

AT = datetime(2026, 11, 14, 9, 0, tzinfo=UTC)
OWNER = UUID("00000000-0000-4000-8000-000000000001")
KEY = f"{OWNER}/00000000-0000-4000-8000-0000000000aa"
OTHER_KEY = f"{OWNER}/00000000-0000-4000-8000-0000000000bb"
SHA = "a" * 64


def first() -> Avatar:
    return Avatar.first(
        account_id=OWNER, storage_key=KEY, sha256=SHA, width=512, height=512, size_bytes=900, at=AT
    )


def test_limits_match_the_adr() -> None:
    assert AVATAR_MAX_BYTES == 5 * 1024 * 1024
    assert AVATAR_MIN_SHORT_SIDE_PX == 128
    assert AVATAR_SIDE_PX == 512


def test_a_first_avatar_is_version_one() -> None:
    avatar = first()
    assert avatar.version == 1
    assert avatar.updated_at == AT
    assert avatar.storage_key == KEY


def test_replacing_bumps_the_version_and_keeps_the_owner() -> None:
    later = AT + timedelta(minutes=5)
    replaced = first().replaced(
        storage_key=OTHER_KEY, sha256="b" * 64, width=512, height=512, size_bytes=1200, at=later
    )
    assert replaced.version == 2
    assert replaced.account_id == OWNER
    assert replaced.storage_key == OTHER_KEY
    assert replaced.updated_at == later
    assert replaced.size_bytes == 1200


def test_the_key_must_belong_to_the_owner() -> None:
    with pytest.raises(InvalidAvatar):
        Avatar.first(
            account_id=OWNER,
            storage_key="00000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-0000000000aa",
            sha256=SHA,
            width=512,
            height=512,
            size_bytes=900,
            at=AT,
        )


@pytest.mark.parametrize(
    "change",
    [
        {"sha256": "xyz"},
        {"width": 0},
        {"height": -1},
        {"size_bytes": 0},
        {"version": 0},
    ],
)
def test_metadata_must_be_well_formed(change: dict[str, object]) -> None:
    values: dict[str, object] = {
        "account_id": OWNER,
        "storage_key": KEY,
        "sha256": SHA,
        "width": 512,
        "height": 512,
        "size_bytes": 900,
        "version": 1,
        "updated_at": AT,
        **change,
    }
    with pytest.raises(InvalidAvatar):
        Avatar(**values)  # type: ignore[arg-type]


def test_timestamps_must_be_timezone_aware() -> None:
    with pytest.raises(DomainError):
        Avatar.first(
            account_id=OWNER,
            storage_key=KEY,
            sha256=SHA,
            width=512,
            height=512,
            size_bytes=900,
            at=datetime(2026, 11, 14, 9, 0),  # noqa: DTZ001 - naive on purpose
        )
