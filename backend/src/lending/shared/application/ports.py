"""Ports shared by application services across contexts. See ADR 0003."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from lending.shared.domain.model import DomainEvent


class Clock(Protocol):
    def now(self) -> datetime: ...


@dataclass(frozen=True, slots=True)
class IdempotencyRecord:
    fingerprint: str
    resource_id: str
    # Serialized original response, returned verbatim on replay (ADR 0003).
    response: str


def fingerprint(fields: Mapping[str, object]) -> str:
    """Stable hash of a command's fields, used to detect key reuse with a different request."""
    canonical = json.dumps(fields, sort_keys=True, default=str, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()


class IdempotencyStore(Protocol):
    def get(self, scope: str, key: str) -> IdempotencyRecord | None: ...

    def put(self, scope: str, key: str, record: IdempotencyRecord) -> None: ...


class Outbox(Protocol):
    def append(self, events: Sequence[DomainEvent]) -> None: ...
