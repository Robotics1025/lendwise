"""JSON form of domain events, shared by the outbox writers and the activity readers."""

from __future__ import annotations

import dataclasses
from collections.abc import Mapping
from datetime import UTC, date, datetime
from decimal import Decimal
from enum import Enum
from typing import Any
from uuid import UUID

from lending.shared.domain.money import Money


def to_json(value: object) -> Any:
    """JSON-safe form of an event field. Decimals become strings so no precision is lost."""
    if value is None or isinstance(value, bool | int | str):
        return value
    if isinstance(value, Decimal):
        return f"{value:f}"
    if isinstance(value, Money):
        return {"amount": f"{value.amount:f}", "currency": value.currency}
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, Enum):
        return to_json(value.value)
    if isinstance(value, datetime):
        return value.astimezone(UTC).isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        return {f.name: to_json(getattr(value, f.name)) for f in dataclasses.fields(value)}
    if isinstance(value, Mapping):
        return {str(k): to_json(v) for k, v in value.items()}
    if isinstance(value, list | tuple | frozenset | set):
        return [to_json(v) for v in value]
    if isinstance(value, float):
        raise TypeError("floats are not allowed in event payloads; use Decimal")
    raise TypeError(f"cannot serialise {type(value).__name__} to JSON")


def aggregate_id(event: object) -> UUID | None:
    """Origination events identify their aggregate by `application_id`."""
    value = getattr(event, "application_id", None)
    return value if isinstance(value, UUID) else None
