"""A borrower's request to exercise a data-protection right (ADR 0013).

Uganda's Data Protection and Privacy Act 2019 gives a data subject rights of access, correction,
objection and deletion, and lets consent be withdrawn. The company commits to answer each request
within `RESPONSE_DAYS`. A request is `received`, then staff either complete or refuse it, with a
note the borrower can read. The legal reading of these rights is a human checkpoint: the texts
here are drafts for counsel (docs/legal/README.md).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from enum import StrEnum
from uuid import UUID

from lending.shared.domain.model import (
    AggregateRoot,
    DomainError,
    DomainEvent,
    StateConflict,
    require_utc,
)
from lending.shared.domain.text import InvalidText, clean_text

RESPONSE_DAYS = 30
MAX_TEXT = 1000

# Shown with every deletion request. DRAFT wording: counsel confirms the retention periods.
RETENTION_NOTICE = (
    "We will delete or anonymise the personal data we no longer need. We must keep loan records "
    "(agreements, repayments and the identity details tied to them) for the legal retention "
    "period, currently proposed as 7 years after your last loan closes, and anything needed "
    "for an open dispute or complaint. See the Privacy Policy, section 'How long we keep data'."
)


class InvalidDataRequest(DomainError):
    pass


class RequestKind(StrEnum):
    ACCESS = "access"
    DELETION = "deletion"
    CORRECTION = "correction"
    WITHDRAW_CONSENT = "withdraw_consent"


class RequestStatus(StrEnum):
    RECEIVED = "received"
    COMPLETED = "completed"
    REFUSED = "refused"


class Outcome(StrEnum):
    COMPLETED = "completed"
    REFUSED = "refused"


@dataclass(frozen=True, kw_only=True)
class DataRequestReceived(DomainEvent):
    request_id: UUID
    borrower_id: str
    kind: RequestKind


@dataclass(frozen=True, kw_only=True)
class DataRequestDecided(DomainEvent):
    request_id: UUID
    borrower_id: str
    outcome: Outcome
    decided_by: str


def _text(value: str | None, name: str) -> str | None:
    if value is None:
        return None
    try:
        cleaned = clean_text(value, field=name, high=MAX_TEXT, multiline=True)
    except InvalidText as error:
        raise InvalidDataRequest(str(error), field=name) from None
    return cleaned or None


class DataRequest(AggregateRoot):
    def __init__(
        self,
        *,
        id: UUID,
        borrower_id: str,
        kind: RequestKind,
        details: str | None,
        status: RequestStatus,
        created_at: datetime,
        due_at: datetime,
        decided_at: datetime | None = None,
        decided_by: str | None = None,
        note: str | None = None,
        version: int = 0,
    ) -> None:
        super().__init__()
        self.id = id
        self.borrower_id = borrower_id
        self.kind = kind
        self.details = details
        self.status = status
        self.created_at = require_utc(created_at, "created_at")
        self.due_at = require_utc(due_at, "due_at")
        self.decided_at = None if decided_at is None else require_utc(decided_at, "decided_at")
        self.decided_by = decided_by
        self.note = note
        self.version = version

    @classmethod
    def receive(
        cls,
        request_id: UUID,
        borrower_id: str,
        kind: RequestKind,
        details: str | None,
        at: datetime,
    ) -> DataRequest:
        if not borrower_id:
            raise InvalidDataRequest("borrower_id is required")
        at = require_utc(at, "at")
        request = cls(
            id=request_id,
            borrower_id=borrower_id,
            kind=kind,
            details=_text(details, "details"),
            status=RequestStatus.RECEIVED,
            created_at=at,
            due_at=at + timedelta(days=RESPONSE_DAYS),
        )
        request._record(
            DataRequestReceived(
                occurred_at=at, request_id=request_id, borrower_id=borrower_id, kind=kind
            )
        )
        return request

    @property
    def is_open(self) -> bool:
        return self.status is RequestStatus.RECEIVED

    @property
    def retention_notice(self) -> str | None:
        return RETENTION_NOTICE if self.kind is RequestKind.DELETION else None

    def decide(self, outcome: Outcome, note: str, decided_by: str, at: datetime) -> None:
        if not self.is_open:
            raise StateConflict(f"data request is already {self.status.value}")
        at = require_utc(at, "at")
        if at < self.created_at:
            raise InvalidDataRequest("a decision cannot predate the request")
        cleaned = _text(note, "note")
        if cleaned is None:
            raise InvalidDataRequest("a note for the borrower is required")
        if not decided_by:
            raise InvalidDataRequest("decided_by is required")
        self.status = RequestStatus(outcome.value)
        self.note = cleaned
        self.decided_by = decided_by
        self.decided_at = at
        self._record(
            DataRequestDecided(
                occurred_at=at,
                request_id=self.id,
                borrower_id=self.borrower_id,
                outcome=outcome,
                decided_by=decided_by,
            )
        )
