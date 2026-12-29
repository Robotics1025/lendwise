"""Unit tests for assistant PostgreSQL serialization and table metadata."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy import DateTime, Text
from sqlalchemy.dialects import postgresql
from sqlalchemy.dialects.postgresql import JSONB

from lending.shared.domain.model import DomainError
from lending.support.domain.assistant import (
    AssistantAction,
    AssistantActionKind,
    AssistantConversation,
    AssistantMessage,
    AssistantRole,
    AssistantSource,
)
from lending.support.infrastructure.assistant_postgres import (
    PostgresConversationStore,
    _deserialize_message,
    _serialize_message,
    assistant_conversations,
)

AT_UTC = datetime(2026, 12, 29, 10, 30, 0, tzinfo=UTC)
EAT = timezone(timedelta(hours=3))


def test_table_definition_matches_contract() -> None:
    assert assistant_conversations.schema == "support"
    assert assistant_conversations.name == "assistant_conversations"

    cols = assistant_conversations.c
    assert list(cols.keys()) == [
        "id",
        "borrower_id",
        "topic",
        "messages",
        "created_at",
        "updated_at",
    ]
    assert isinstance(cols.id.type, Text) and cols.id.primary_key
    assert isinstance(cols.borrower_id.type, Text) and not cols.borrower_id.nullable
    assert isinstance(cols.topic.type, Text) and cols.topic.nullable
    assert isinstance(cols.messages.type, JSONB) and not cols.messages.nullable
    assert isinstance(cols.created_at.type, DateTime) and cols.created_at.type.timezone
    assert not cols.created_at.nullable
    assert isinstance(cols.updated_at.type, DateTime) and cols.updated_at.type.timezone
    assert not cols.updated_at.nullable

    indexes = {
        idx.name: [col.name for col in idx.columns] for idx in assistant_conversations.indexes
    }
    assert indexes["ix_assistant_conversations_borrower"] == ["borrower_id", "updated_at"]


def test_message_serialization_round_trip() -> None:
    original = AssistantMessage(
        role=AssistantRole.ASSISTANT,
        text="You can repay on MTN MoMo.",
        at=AT_UTC,
        sources=[AssistantSource(slug="how-to-repay", title="How to repay")],
        actions=[
            AssistantAction(
                kind=AssistantActionKind.OPEN_SCREEN,
                label="View loans",
                value="/loans",
            ),
            AssistantAction(kind="custom_action", label="More", value="x"),
        ],
        handoff_ticket_id="ticket-123",
    )

    payload = _serialize_message(original)
    assert payload == {
        "role": "assistant",
        "text": "You can repay on MTN MoMo.",
        "at": "2026-12-29T10:30:00+00:00",
        "sources": [{"slug": "how-to-repay", "title": "How to repay"}],
        "actions": [
            {"kind": "open_screen", "label": "View loans", "value": "/loans"},
            {"kind": "custom_action", "label": "More", "value": "x"},
        ],
        "handoff_ticket_id": "ticket-123",
    }

    restored = _deserialize_message(payload)
    assert restored == original
    assert restored.actions[0].kind is AssistantActionKind.OPEN_SCREEN
    assert restored.actions[1].kind == "custom_action"
    assert restored.at.tzinfo == UTC


def test_message_deserialization_normalizes_offset_to_utc_and_rejects_naive() -> None:
    eat_time = AT_UTC.astimezone(EAT)
    restored = _deserialize_message(
        {
            "role": "borrower",
            "text": "Hello",
            "at": eat_time.isoformat(),
            "sources": [],
            "actions": [],
            "handoff_ticket_id": None,
        }
    )
    assert restored.at == AT_UTC
    assert restored.at.utcoffset() == timedelta(0)
    assert restored.role is AssistantRole.BORROWER
    assert restored.handoff_ticket_id is None

    with pytest.raises(DomainError):
        _deserialize_message(
            {
                "role": "borrower",
                "text": "Hello",
                "at": "2026-12-29T10:30:00",
            }
        )


class _FakeResult:
    def __init__(self, row: Any) -> None:
        self._row = row

    def first(self) -> Any:
        return self._row


class _FakeConnection:
    def __init__(self, row: Any = None) -> None:
        self.row = row
        self.statements: list[Any] = []

    def __enter__(self) -> _FakeConnection:
        return self

    def __exit__(self, *args: object) -> None:
        return None

    def execute(self, statement: Any) -> _FakeResult:
        self.statements.append(statement)
        return _FakeResult(self.row)


class _FakeEngine:
    def __init__(self, row: Any = None) -> None:
        self.connection = _FakeConnection(row)

    def connect(self) -> _FakeConnection:
        return self.connection

    def begin(self) -> _FakeConnection:
        return self.connection


def test_store_save_emits_postgres_upsert_and_get_normalizes_utc() -> None:
    conv = AssistantConversation.start(
        conversation_id="c-unit12345678",
        borrower_id="b-1",
        at=AT_UTC,
    )
    conv.set_topic_if_empty("repayment")
    msg = AssistantMessage(role=AssistantRole.BORROWER, text="How?", at=AT_UTC)
    conv.add_message(msg, at=AT_UTC)

    write_engine = _FakeEngine()
    store = PostgresConversationStore(write_engine)  # type: ignore[arg-type]
    store.save(conv)

    [stmt] = write_engine.connection.statements
    compiled = str(stmt.compile(dialect=postgresql.dialect()))
    assert "INSERT INTO support.assistant_conversations" in compiled
    assert "ON CONFLICT (id) DO UPDATE SET" in compiled
    assert "borrower_id" not in compiled.split("DO UPDATE SET", 1)[1]

    row = SimpleNamespace(
        id=conv.id,
        borrower_id="b-1",
        topic="repayment",
        messages=[_serialize_message(msg)],
        created_at=AT_UTC.astimezone(EAT),
        updated_at=AT_UTC.astimezone(EAT),
    )
    read_engine = _FakeEngine(row=row)
    loaded = PostgresConversationStore(read_engine).get(conv.id)  # type: ignore[arg-type]
    assert loaded is not None
    assert loaded.id == conv.id
    assert loaded.topic == "repayment"
    assert loaded.created_at == AT_UTC and loaded.created_at.utcoffset() == timedelta(0)
    assert loaded.updated_at == AT_UTC and loaded.updated_at.utcoffset() == timedelta(0)
    assert loaded.messages == [msg]

    missing_engine = _FakeEngine(row=None)
    assert PostgresConversationStore(missing_engine).get("c-missing") is None  # type: ignore[arg-type]
