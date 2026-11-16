"""Ports the assistant application service depends on."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

from lending.support.domain.assistant import (
    AssistantAction,
    AssistantConversation,
    AssistantMessage,
    AssistantSource,
)


@dataclass(frozen=True, slots=True)
class KnowledgeArticle:
    slug: str
    title: str
    topics: list[str]
    body: str

    def to_source(self) -> AssistantSource:
        return AssistantSource(slug=self.slug, title=self.title)


@dataclass(frozen=True, slots=True)
class LlmGenerationResult:
    text: str
    topic: str | None = None
    sources: list[AssistantSource] | None = None
    actions: list[AssistantAction] | None = None
    handoff_ticket_id: str | None = None


class KnowledgeBase(Protocol):
    def search(self, query: str, *, limit: int = 3) -> list[KnowledgeArticle]:
        """Return the most relevant articles for the borrower's query."""
        ...

    def all_articles(self) -> list[KnowledgeArticle]: ...


class ConversationStore(Protocol):
    def get(self, conversation_id: str) -> AssistantConversation | None: ...

    def save(self, conversation: AssistantConversation) -> None: ...


class AssistantLlmGateway(Protocol):
    def generate_reply(
        self,
        query: str,
        history: list[AssistantMessage],
        relevant_articles: list[KnowledgeArticle],
    ) -> LlmGenerationResult:
        """Generate a response using LangGraph / Groq or fallback."""
        ...
