"""Read-side contracts for application lists: filters and opaque keyset cursors (Task B5).

Lists are ordered newest first by `submitted_at`, ties broken by `id` (both descending). A cursor
is the base64url of `"<submitted_at ISO 8601>|<id>"` of the last item on the previous page, so
paging stays stable when many applications share a timestamp.
"""

from __future__ import annotations

import base64
import binascii
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from lending.shared.application.errors import InvalidRequest

MAX_LIMIT = 100


@dataclass(frozen=True, slots=True)
class ApplicationFilter:
    borrower_id: str | None = None
    statuses: tuple[str, ...] = ()  # any of these; empty means all
    assignee_id: str | None = None


@dataclass(frozen=True, slots=True, order=True)
class Position:
    """Where a page ends, in list order."""

    submitted_at: datetime
    id: UUID


def encode_cursor(position: Position) -> str:
    raw = f"{position.submitted_at.isoformat()}|{position.id}"
    return base64.urlsafe_b64encode(raw.encode()).decode()


def decode_cursor(cursor: str) -> Position:
    try:
        raw = base64.urlsafe_b64decode(cursor.encode("ascii")).decode()
        at, application_id = raw.split("|")
        submitted_at = datetime.fromisoformat(at)
        if submitted_at.utcoffset() is None:
            raise ValueError("naive timestamp")
        return Position(submitted_at, UUID(application_id))
    except (ValueError, UnicodeError, binascii.Error):
        raise InvalidRequest("invalid pagination cursor") from None


def check_limit(limit: int) -> int:
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= MAX_LIMIT:
        raise InvalidRequest(f"limit must be between 1 and {MAX_LIMIT}")
    return limit
