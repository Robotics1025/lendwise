"""Unit tests for AssistantService."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest

from lending.shared.application.errors import NotFound, PermissionDenied
from lending.shared.application.security import Actor, Role
from lending.support.application.assistant_ports import KnowledgeArticle
from lending.support.application.assistant_service import AssistantService
from lending.support.domain.assistant import (
    AssistantActionKind,
    AssistantRole,
)
from lending.support.infrastructure.assistant_in_memory import InMemoryConversationStore
from lending.support.infrastructure.assistant_knowledge import MarkdownKnowledgeBase
from lending.support.infrastructure.assistant_llm import FallbackLlmGateway

NOW = datetime(2026, 11, 16, 14, 0, tzinfo=UTC)
BORROWER = Actor(id="borrower-1", roles=frozenset({Role.BORROWER}))
STAFF = Actor(id="staff-1", roles=frozenset({Role.LOAN_OFFICER}))


@pytest.fixture
def service() -> AssistantService:
    articles = [
        KnowledgeArticle(
            slug="repay-early",
            title="Can I repay early?",
            topics=["repayment"],
            body="Yes. You can repay your loan early at any time with no penalty.",
        ),
        KnowledgeArticle(
            slug="payout-failed",
            title="My payout failed",
            topics=["payout"],
            body="If your payout failed, you owe nothing until money is received.",
        ),
    ]
    return AssistantService(
        store=InMemoryConversationStore(),
        knowledge=MarkdownKnowledgeBase(articles),
        llm=FallbackLlmGateway(),
        clock=lambda: NOW,
    )


def test_greeting_when_opened_with_empty_text(service: AssistantService) -> None:
    conv_id, reply, _ = service.send_message(
        BORROWER,
        conversation_id=None,
        text="",
    )

    assert conv_id.startswith("c-")
    assert reply.role == AssistantRole.ASSISTANT
    assert "help" in reply.text.lower()
    assert len(reply.actions) >= 2
    # Open ticket action must always be available
    assert any(a.kind == AssistantActionKind.OPEN_TICKET for a in reply.actions)


def test_send_message_in_conversation(service: AssistantService) -> None:
    conv_id, _, _ = service.send_message(
        BORROWER,
        conversation_id=None,
        text="",
    )

    conv_id2, reply2, _ = service.send_message(
        BORROWER,
        conversation_id=conv_id,
        text="Can I repay early?",
    )

    assert conv_id2 == conv_id
    assert reply2.role == AssistantRole.ASSISTANT
    assert len(reply2.sources) > 0
    assert reply2.sources[0].slug == "repay-early"
    assert any(a.kind == AssistantActionKind.OPEN_TICKET for a in reply2.actions)


def test_get_conversation_history(service: AssistantService) -> None:
    conv_id, _, _ = service.send_message(
        BORROWER,
        conversation_id=None,
        text="How do I repay?",
    )

    history = service.get_conversation(BORROWER, conv_id)
    assert len(history) == 2
    assert history[0].role == AssistantRole.BORROWER
    assert history[0].text == "How do I repay?"
    assert history[1].role == AssistantRole.ASSISTANT


def test_staff_cannot_use_borrower_assistant(service: AssistantService) -> None:
    with pytest.raises(PermissionDenied):
        service.send_message(STAFF, conversation_id=None, text="hello")


def test_conversation_isolation_between_borrowers(service: AssistantService) -> None:
    conv_id, _, _ = service.send_message(
        BORROWER,
        conversation_id=None,
        text="My private question",
    )

    other_borrower = Actor(id="borrower-2", roles=frozenset({Role.BORROWER}))
    with pytest.raises(NotFound):
        service.get_conversation(other_borrower, conv_id)
