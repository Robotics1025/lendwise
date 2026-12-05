"""Read models for data-rights requests (contract types `DataRequest`, `StaffDataRequest`)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime

from lending.privacy.domain.data_request import DataRequest
from lending.shared.application.serialization import from_primitive, to_primitive


def _iso(value: datetime | None) -> str | None:
    return None if value is None else value.isoformat()


@dataclass(frozen=True, slots=True)
class DataRequestView:
    """What the borrower sees: never who on the staff decided."""

    id: str
    kind: str
    status: str
    details: str | None
    created_at: str
    due_at: str
    decided_at: str | None
    note: str | None
    retention_notice: str | None

    @classmethod
    def of(cls, request: DataRequest) -> DataRequestView:
        return cls(
            id=str(request.id),
            kind=request.kind.value,
            status=request.status.value,
            details=request.details,
            created_at=request.created_at.isoformat(),
            due_at=request.due_at.isoformat(),
            decided_at=_iso(request.decided_at),
            note=request.note,
            retention_notice=request.retention_notice,
        )

    def to_dict(self) -> dict[str, object]:
        result: dict[str, object] = to_primitive(self)
        return result

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), sort_keys=True)

    @classmethod
    def from_json(cls, raw: str) -> DataRequestView:
        return from_primitive(cls, json.loads(raw))


@dataclass(frozen=True, slots=True)
class StaffDataRequestView:
    id: str
    borrower_id: str
    kind: str
    status: str
    details: str | None
    created_at: str
    due_at: str
    overdue: bool
    decided_at: str | None
    decided_by: str | None
    note: str | None
    retention_notice: str | None

    @classmethod
    def of(cls, request: DataRequest, now: datetime) -> StaffDataRequestView:
        return cls(
            id=str(request.id),
            borrower_id=request.borrower_id,
            kind=request.kind.value,
            status=request.status.value,
            details=request.details,
            created_at=request.created_at.isoformat(),
            due_at=request.due_at.isoformat(),
            overdue=request.is_open and now > request.due_at,
            decided_at=_iso(request.decided_at),
            decided_by=request.decided_by,
            note=request.note,
            retention_notice=request.retention_notice,
        )

    def to_dict(self) -> dict[str, object]:
        result: dict[str, object] = to_primitive(self)
        return result

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), sort_keys=True)

    @classmethod
    def from_json(cls, raw: str) -> StaffDataRequestView:
        return from_primitive(cls, json.loads(raw))
