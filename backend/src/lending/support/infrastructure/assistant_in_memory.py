"""In-memory storage for assistant conversations."""

from __future__ import annotations

import copy
import threading

from lending.support.application.assistant_ports import ConversationStore
from lending.support.domain.assistant import AssistantConversation


class InMemoryConversationStore(ConversationStore):
    def __init__(self) -> None:
        self._conversations: dict[str, AssistantConversation] = {}
        self._lock = threading.Lock()

    def get(self, conversation_id: str) -> AssistantConversation | None:
        with self._lock:
            conv = self._conversations.get(conversation_id)
            if conv is None:
                return None
            return copy.deepcopy(conv)

    def save(self, conversation: AssistantConversation) -> None:
        with self._lock:
            self._conversations[conversation.id] = copy.deepcopy(conversation)

    def clear(self) -> None:
        with self._lock:
            self._conversations.clear()
