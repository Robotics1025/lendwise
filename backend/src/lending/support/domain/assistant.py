"""Borrower support assistant domain models and rules."""

from __future__ import annotations

import secrets
from dataclasses import dataclass, field
from datetime import datetime
from enum import StrEnum

from lending.shared.domain.model import AggregateRoot, DomainError, require_utc

_CONVERSATION_ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789"


class AssistantActionKind(StrEnum):
    CHOOSE_TOPIC = "choose_topic"
    OPEN_SCREEN = "open_screen"
    OPEN_TICKET = "open_ticket"


class AssistantRole(StrEnum):
    BORROWER = "borrower"
    ASSISTANT = "assistant"


@dataclass(frozen=True, slots=True)
class AssistantSource:
    slug: str
    title: str

    def to_dict(self) -> dict[str, str]:
        return {"slug": self.slug, "title": self.title}


@dataclass(frozen=True, slots=True)
class AssistantAction:
    kind: AssistantActionKind | str
    label: str
    value: str

    def to_dict(self) -> dict[str, str]:
        return {
            "kind": str(self.kind),
            "label": self.label,
            "value": self.value,
        }


@dataclass(frozen=True, slots=True)
class AssistantMessage:
    role: AssistantRole
    text: str
    at: datetime
    sources: list[AssistantSource] = field(default_factory=list)
    actions: list[AssistantAction] = field(default_factory=list)
    handoff_ticket_id: str | None = None

    def __post_init__(self) -> None:
        require_utc(self.at, "at")

    def to_dict(self) -> dict[str, object]:
        return {
            "role": str(self.role),
            "text": self.text,
            "at": self.at.isoformat(),
            "sources": [s.to_dict() for s in self.sources],
            "actions": [a.to_dict() for a in self.actions],
            "handoff": {"ticket_id": self.handoff_ticket_id} if self.handoff_ticket_id else None,
        }


def generate_conversation_id() -> str:
    """A fresh conversation identifier starting with 'c-'."""
    suffix = "".join(secrets.choice(_CONVERSATION_ID_ALPHABET) for _ in range(12))
    return f"c-{suffix}"


class AssistantConversation(AggregateRoot):
    """An ongoing help dialogue between a borrower and the assistant."""

    def __init__(
        self,
        *,
        id: str,
        borrower_id: str,
        created_at: datetime,
        updated_at: datetime,
        messages: list[AssistantMessage] | None = None,
        topic: str | None = None,
    ) -> None:
        super().__init__()
        if not id:
            raise DomainError("conversation id is required")
        if not borrower_id:
            raise DomainError("borrower_id is required")
        self.id = id
        self.borrower_id = borrower_id
        self.created_at = require_utc(created_at, "created_at")
        self.updated_at = require_utc(updated_at, "updated_at")
        self.messages: list[AssistantMessage] = list(messages or [])
        self.topic: str | None = topic

    @classmethod
    def start(
        cls,
        *,
        conversation_id: str,
        borrower_id: str,
        at: datetime,
    ) -> AssistantConversation:
        return cls(
            id=conversation_id,
            borrower_id=borrower_id,
            created_at=at,
            updated_at=at,
            messages=[],
        )

    def add_message(self, message: AssistantMessage, *, at: datetime) -> None:
        self.messages.append(message)
        self.updated_at = require_utc(at, "at")

    def set_topic_if_empty(self, topic: str | None) -> None:
        if self.topic is None and topic:
            self.topic = topic
