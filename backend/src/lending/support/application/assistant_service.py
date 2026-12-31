"""Application service orchestrating borrower assistant conversations."""

from __future__ import annotations

import re
from collections import defaultdict, deque
from collections.abc import Callable
from dataclasses import replace
from datetime import datetime, timedelta

from lending.shared.application.errors import CodedError, NotFound, PermissionDenied
from lending.shared.application.security import Actor, Role
from lending.support.application.assistant_ports import (
    AssistantLlmGateway,
    BorrowerToolboxFactory,
    ConversationStore,
    KnowledgeBase,
)
from lending.support.domain.assistant import (
    AssistantAction,
    AssistantActionKind,
    AssistantConversation,
    AssistantMessage,
    AssistantRole,
    generate_conversation_id,
)

GREETING_TEXT = "Hello! I'm here to help. What can I help you with today?"

DEFAULT_TOPIC_ACTIONS = [
    AssistantAction(
        kind=AssistantActionKind.CHOOSE_TOPIC,
        label="Repaying",
        value="How do I repay my loan?",
    ),
    AssistantAction(
        kind=AssistantActionKind.CHOOSE_TOPIC,
        label="Money not received",
        value="I did not receive my money",
    ),
    AssistantAction(
        kind=AssistantActionKind.CHOOSE_TOPIC,
        label="ID check",
        value="How long does the ID check take?",
    ),
    AssistantAction(
        kind=AssistantActionKind.CHOOSE_TOPIC,
        label="My loan",
        value="How do I apply for a loan?",
    ),
    AssistantAction(
        kind=AssistantActionKind.OPEN_TICKET,
        label="Talk to a person",
        value="",
    ),
]


RATE_LIMIT_MESSAGES = 20
RATE_LIMIT_WINDOW = timedelta(minutes=10)

# National ID numbers (CM/CF + 12) and Ugandan phone numbers in any common spelling.
_NIN = re.compile(r"\bC[MF][A-Z0-9]{12}\b", re.IGNORECASE)
_PHONE = re.compile(r"(?:\+?256|0)[\s-]?7\d{2}[\s-]?\d{3}[\s-]?\d{3}\b")
_LONG_DIGITS = re.compile(r"\b\d{9,}\b")  # card numbers, ID card numbers


class AssistantRateLimited(CodedError):
    status_code = 429
    error_code = "assistant_rate_limited"


def redact(text: str) -> str:
    """Hide ID and phone numbers before text leaves our system for the model."""
    text = _NIN.sub("[ID number]", text)
    text = _PHONE.sub("[phone number]", text)
    return _LONG_DIGITS.sub("[number]", text)


class AssistantService:
    def __init__(
        self,
        *,
        store: ConversationStore,
        knowledge: KnowledgeBase,
        llm: AssistantLlmGateway,
        clock: Callable[[], datetime],
        toolbox_factory: BorrowerToolboxFactory | None = None,
    ) -> None:
        self._store = store
        self._knowledge = knowledge
        self._llm = llm
        self._clock = clock
        self._toolbox_factory = toolbox_factory
        self._recent: dict[str, deque[datetime]] = defaultdict(deque)

    def send_message(
        self,
        actor: Actor,
        *,
        conversation_id: str | None,
        text: str,
    ) -> tuple[str, AssistantMessage, str | None]:
        """Process incoming borrower message.

        Returns (conversation_id, reply_message, topic).
        """
        if not actor.has(Role.BORROWER):
            raise PermissionDenied("only borrowers can use the help assistant")

        now = self._clock()
        cleaned_text = text.strip()
        if cleaned_text:
            self._check_rate(actor.id, now)

        # If borrower opened Help tab (empty text and no conversation_id)
        if not cleaned_text and not conversation_id:
            new_id = generate_conversation_id()
            greeting = AssistantMessage(
                role=AssistantRole.ASSISTANT,
                text=GREETING_TEXT,
                at=now,
                sources=[],
                actions=list(DEFAULT_TOPIC_ACTIONS),
            )
            new_conv = AssistantConversation.start(
                conversation_id=new_id,
                borrower_id=actor.id,
                at=now,
            )
            new_conv.add_message(greeting, at=now)
            self._store.save(new_conv)
            return (new_id, greeting, None)

        # Look up existing conversation or start new one
        conv: AssistantConversation | None = None
        if conversation_id:
            found = self._store.get(conversation_id)
            if found and found.borrower_id == actor.id:
                conv = found

        if conv is None:
            conv_id = (
                conversation_id
                if conversation_id and conversation_id.startswith("c-")
                else generate_conversation_id()
            )
            conv = AssistantConversation.start(
                conversation_id=conv_id,
                borrower_id=actor.id,
                at=now,
            )

        # If empty text on existing conversation, return prompt
        if not cleaned_text:
            prompt_msg = AssistantMessage(
                role=AssistantRole.ASSISTANT,
                text="How can I help you?",
                at=now,
                sources=[],
                actions=list(DEFAULT_TOPIC_ACTIONS),
            )
            conv.add_message(prompt_msg, at=now)
            self._store.save(conv)
            return (conv.id, prompt_msg, conv.topic)

        # Record borrower message
        user_msg = AssistantMessage(
            role=AssistantRole.BORROWER,
            text=cleaned_text,
            at=now,
        )
        conv.add_message(user_msg, at=now)

        # Retrieve relevant articles from knowledge base
        articles = self._knowledge.search(cleaned_text, limit=3)

        toolbox = (
            self._toolbox_factory.for_borrower(actor, conversation_id=conv.id)
            if self._toolbox_factory is not None
            else None
        )

        # Generate reply
        gen_result = self._llm.generate_reply(
            query=redact(cleaned_text),
            history=[replace(m, text=redact(m.text)) for m in conv.messages[:-1]],
            relevant_articles=articles,
            toolbox=toolbox,
        )

        sources = (
            gen_result.sources
            if gen_result.sources is not None
            else [a.to_source() for a in articles[:2]]
        )
        actions = list(gen_result.actions or [])
        # Ensure 'Talk to a person' action is always present if not already added
        if not any(a.kind == AssistantActionKind.OPEN_TICKET for a in actions):
            actions.append(
                AssistantAction(
                    kind=AssistantActionKind.OPEN_TICKET,
                    label="Talk to a person",
                    value="",
                )
            )

        if gen_result.topic:
            conv.set_topic_if_empty(gen_result.topic)

        reply_msg = AssistantMessage(
            role=AssistantRole.ASSISTANT,
            text=gen_result.text,
            at=now,
            sources=sources,
            actions=actions,
            handoff_ticket_id=gen_result.handoff_ticket_id,
        )
        conv.add_message(reply_msg, at=now)
        self._store.save(conv)

        return (conv.id, reply_msg, conv.topic)

    def _check_rate(self, borrower_id: str, now: datetime) -> None:
        recent = self._recent[borrower_id]
        while recent and now - recent[0] >= RATE_LIMIT_WINDOW:
            recent.popleft()
        if len(recent) >= RATE_LIMIT_MESSAGES:
            raise AssistantRateLimited(
                "You have sent a lot of messages. Please wait a few minutes, or tap"
                " Talk to a person."
            )
        recent.append(now)

    def get_conversation(self, actor: Actor, conversation_id: str) -> list[AssistantMessage]:
        if not actor.has(Role.BORROWER):
            raise PermissionDenied("only borrowers can access support conversations")

        conv = self._store.get(conversation_id)
        if conv is None or conv.borrower_id != actor.id:
            raise NotFound(f"conversation {conversation_id} not found")

        return conv.messages
