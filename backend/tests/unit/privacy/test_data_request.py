"""A borrower's data-rights request (DPPA 2019): received, then completed or refused."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from lending.privacy.domain.data_request import (
    RESPONSE_DAYS,
    RETENTION_NOTICE,
    DataRequest,
    DataRequestDecided,
    DataRequestReceived,
    InvalidDataRequest,
    Outcome,
    RequestKind,
    RequestStatus,
)
from lending.shared.domain.model import DomainError, StateConflict

AT = datetime(2026, 11, 11, 9, 30, tzinfo=UTC)


def _received(kind: RequestKind = RequestKind.ACCESS, details: str | None = None) -> DataRequest:
    return DataRequest.receive(uuid4(), "borrower-1", kind, details, AT)


def test_a_request_is_received_and_due_in_thirty_days() -> None:
    request = _received(details="  Please send me a copy  ")
    assert request.status is RequestStatus.RECEIVED
    assert request.is_open
    assert request.due_at == AT + timedelta(days=RESPONSE_DAYS) and RESPONSE_DAYS == 30
    assert request.details == "Please send me a copy"
    [event] = request.pull_events()
    assert isinstance(event, DataRequestReceived) and event.kind is RequestKind.ACCESS


def test_blank_details_are_stored_as_none() -> None:
    assert _received(details="   ").details is None


def test_details_longer_than_1000_characters_are_rejected() -> None:
    with pytest.raises(InvalidDataRequest):
        _received(details="x" * 1001)
    assert _received(details="x" * 1000).details == "x" * 1000


def test_received_at_must_be_timezone_aware() -> None:
    with pytest.raises(DomainError):
        DataRequest.receive(uuid4(), "b", RequestKind.ACCESS, None, datetime(2026, 11, 11))  # noqa: DTZ001


def test_a_deletion_request_carries_the_retention_notice() -> None:
    assert _received(RequestKind.DELETION).retention_notice == RETENTION_NOTICE
    assert "loan records" in RETENTION_NOTICE
    assert _received(RequestKind.ACCESS).retention_notice is None


def test_staff_complete_a_request_with_a_note() -> None:
    request = _received()
    request.pull_events()
    later = AT + timedelta(days=3)
    request.decide(Outcome.COMPLETED, "  Copy sent by email  ", "ops-1", later)
    assert request.status is RequestStatus.COMPLETED and not request.is_open
    assert (request.decided_by, request.decided_at, request.note) == (
        "ops-1",
        later,
        "Copy sent by email",
    )
    [event] = request.pull_events()
    assert isinstance(event, DataRequestDecided) and event.outcome is Outcome.COMPLETED


def test_a_refusal_needs_a_reason() -> None:
    request = _received()
    with pytest.raises(InvalidDataRequest):
        request.decide(Outcome.REFUSED, "   ", "ops-1", AT)
    request.decide(Outcome.REFUSED, "Identity could not be confirmed", "ops-1", AT)
    assert request.status is RequestStatus.REFUSED


def test_a_note_longer_than_1000_characters_is_rejected() -> None:
    with pytest.raises(InvalidDataRequest):
        _received().decide(Outcome.COMPLETED, "x" * 1001, "ops-1", AT)


def test_a_decided_request_cannot_be_decided_again() -> None:
    request = _received()
    request.decide(Outcome.COMPLETED, "done", "ops-1", AT)
    with pytest.raises(StateConflict):
        request.decide(Outcome.REFUSED, "changed my mind", "ops-1", AT)


def test_a_decision_cannot_predate_the_request() -> None:
    with pytest.raises(InvalidDataRequest):
        _received().decide(Outcome.COMPLETED, "done", "ops-1", AT - timedelta(seconds=1))
