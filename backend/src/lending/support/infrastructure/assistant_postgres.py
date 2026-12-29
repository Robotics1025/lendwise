"""PostgreSQL store for AI assistant conversations (schema `support`, migration 0030)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import Column, DateTime, Engine, Index, MetaData, Table, Text, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import insert as pg_insert

from lending.support.application.assistant_ports import ConversationStore
from lending.support.domain.assistant import (
    AssistantAction,
    AssistantActionKind,
    AssistantConversation,
    AssistantMessage,
    AssistantRole,
    AssistantSource,
)

SCHEMA = "support"

metadata = MetaData(schema=SCHEMA)

assistant_conversations = Table(
    "assistant_conversations",
    metadata,
    Column("id", Text, primary_key=True),
    Column("borrower_id", Text, nullable=False),
    Column("topic", Text, nullable=True),
    Column("messages", JSONB, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    Index("ix_assistant_conversations_borrower", "borrower_id", "updated_at"),
)


def _utc(value: datetime) -> datetime:
    return value.astimezone(UTC)


def _serialize_message(message: AssistantMessage) -> dict[str, Any]:
    return {
        "role": message.role.value,
        "text": message.text,
        "at": _utc(message.at).isoformat(),
        "sources": [{"slug": s.slug, "title": s.title} for s in message.sources],
        "actions": [
            {"kind": str(a.kind), "label": a.label, "value": a.value} for a in message.actions
        ],
        "handoff_ticket_id": message.handoff_ticket_id,
    }


def _deserialize_message(raw: dict[str, Any]) -> AssistantMessage:
    at_raw = raw["at"]
    at = datetime.fromisoformat(at_raw) if isinstance(at_raw, str) else at_raw
    if not isinstance(at, datetime):
        raise ValueError(f"invalid assistant message timestamp: {at_raw!r}")
    if at.tzinfo is not None:
        at = _utc(at)

    sources = [
        AssistantSource(slug=str(s["slug"]), title=str(s["title"]))
        for s in (raw.get("sources") or [])
    ]
    actions: list[AssistantAction] = []
    for action in raw.get("actions") or []:
        raw_kind = str(action["kind"])
        kind: AssistantActionKind | str
        try:
            kind = AssistantActionKind(raw_kind)
        except ValueError:
            kind = raw_kind
        actions.append(
            AssistantAction(
                kind=kind,
                label=str(action["label"]),
                value=str(action["value"]),
            )
        )
    handoff_ticket_id = raw.get("handoff_ticket_id")
    return AssistantMessage(
        role=AssistantRole(str(raw["role"])),
        text=str(raw["text"]),
        at=at,
        sources=sources,
        actions=actions,
        handoff_ticket_id=str(handoff_ticket_id) if handoff_ticket_id is not None else None,
    )


class PostgresConversationStore(ConversationStore):
    """PostgreSQL-backed ConversationStore using `support.assistant_conversations`."""

    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def get(self, conversation_id: str) -> AssistantConversation | None:
        c = assistant_conversations.c
        with self._engine.connect() as conn:
            row = conn.execute(
                select(assistant_conversations).where(c.id == conversation_id)
            ).first()
        if row is None:
            return None
        return AssistantConversation(
            id=row.id,
            borrower_id=row.borrower_id,
            created_at=_utc(row.created_at),
            updated_at=_utc(row.updated_at),
            messages=[_deserialize_message(m) for m in (row.messages or [])],
            topic=row.topic,
        )

    def save(self, conversation: AssistantConversation) -> None:
        values = {
            "id": conversation.id,
            "borrower_id": conversation.borrower_id,
            "topic": conversation.topic,
            "messages": [_serialize_message(m) for m in conversation.messages],
            "created_at": _utc(conversation.created_at),
            "updated_at": _utc(conversation.updated_at),
        }
        statement = pg_insert(assistant_conversations).values(**values)
        statement = statement.on_conflict_do_update(
            index_elements=[assistant_conversations.c.id],
            set_={
                "topic": statement.excluded.topic,
                "messages": statement.excluded.messages,
                "updated_at": statement.excluded.updated_at,
            },
        )
        with self._engine.begin() as conn:
            conn.execute(statement)
