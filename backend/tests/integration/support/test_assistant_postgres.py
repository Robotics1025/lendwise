"""PostgreSQL integration tests for PostgresConversationStore."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta

import pytest

pytest.importorskip("testcontainers.postgres")

from sqlalchemy import Engine, delete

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
    assistant_conversations,
)

pytestmark = pytest.mark.postgres
AT = datetime(2026, 12, 29, 10, 0, tzinfo=UTC)
LATER = AT + timedelta(minutes=5)


@pytest.fixture
def clean_conversations(engine: Engine) -> Iterator[Engine]:
    with engine.begin() as conn:
        conn.execute(delete(assistant_conversations))
    yield engine
    with engine.begin() as conn:
        conn.execute(delete(assistant_conversations))


def test_conversation_round_trip_and_upsert(clean_conversations: Engine) -> None:
    store = PostgresConversationStore(clean_conversations)
    assert store.get("c-missing00001") is None

    conv = AssistantConversation.start(
        conversation_id="c-pgtest000001",
        borrower_id="b-1",
        at=AT,
    )
    user_msg = AssistantMessage(
        role=AssistantRole.BORROWER,
        text="How do I repay my loan?",
        at=AT,
    )
    conv.add_message(user_msg, at=AT)
    store.save(conv)

    loaded = store.get(conv.id)
    assert loaded is not None
    assert loaded.id == conv.id
    assert loaded.borrower_id == "b-1"
    assert loaded.topic is None
    assert loaded.created_at == AT and loaded.created_at.utcoffset() == timedelta(0)
    assert loaded.updated_at == AT and loaded.updated_at.utcoffset() == timedelta(0)
    assert loaded.messages == [user_msg]

    reply_msg = AssistantMessage(
        role=AssistantRole.ASSISTANT,
        text="You can repay using MTN MoMo or Airtel Money.",
        at=LATER,
        sources=[AssistantSource(slug="how-to-repay", title="How to repay")],
        actions=[
            AssistantAction(
                kind=AssistantActionKind.OPEN_SCREEN,
                label="View loans",
                value="/loans",
            ),
            AssistantAction(
                kind=AssistantActionKind.OPEN_TICKET,
                label="Talk to a person",
                value="",
            ),
        ],
        handoff_ticket_id="ticket-001",
    )
    loaded.set_topic_if_empty("repayment")
    loaded.add_message(reply_msg, at=LATER)
    store.save(loaded)

    updated = store.get(conv.id)
    assert updated is not None
    assert updated.borrower_id == "b-1"
    assert updated.topic == "repayment"
    assert updated.created_at == AT and updated.created_at.utcoffset() == timedelta(0)
    assert updated.updated_at == LATER and updated.updated_at.utcoffset() == timedelta(0)
    assert updated.messages == [user_msg, reply_msg]
    assert updated.messages[1].at.tzinfo == UTC
    assert updated.messages[1].handoff_ticket_id == "ticket-001"
