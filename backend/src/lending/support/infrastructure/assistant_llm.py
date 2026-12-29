"""LangGraph + LangChain + Groq assistant LLM gateway."""

from __future__ import annotations

import json
import logging
import os
import re
from typing import Any, TypedDict, cast

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_groq import ChatGroq
from langgraph.graph import END, START, StateGraph

from lending.support.application.assistant_ports import (
    AssistantLlmGateway,
    KnowledgeArticle,
    LlmGenerationResult,
)
from lending.support.domain.assistant import (
    AssistantAction,
    AssistantActionKind,
    AssistantMessage,
    AssistantRole,
)

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are LendWise Support Assistant for a digital lending platform in Uganda.
Borrowers borrow money via web/mobile and receive payouts through MTN MoMo or Airtel Money.

Your job:
1. Answer the borrower's query clearly, concisely, and courteously.
2. Rely strictly on the provided knowledge base articles. Do not invent fees, limits, or policies.
3. Keep answers to 1-3 short paragraphs or bullet points.
4. If the borrower asks about a problem that requires staff assistance
   (such as a disputed payment, fraud, unreadable ID, or account closure), advise them to contact
   the team.
5. Identify the primary category/topic of the question:
   "loan", "repayment", "payout", "account", "id_check", or "other".
6. Suggest relevant next action buttons:
   - "choose_topic": suggest follow-up questions
   - "open_screen": direct borrower to a valid in-app screen:
     Valid screens: /home, /loans, /loans/detail, /loans/activity, /borrow, /offer,
     /applications, /account, /account/level, /account/payments, /account/security,
     /account/invite, /settings, /notifications, /help, /help/chat, /verify
   - "open_ticket": connect with human support
7. Write the answer as plain text for a phone chat bubble. Do not use Markdown: no asterisks,
   no "#" headings, no tables. For steps, put each step on its own line starting with "- ".

You must respond with ONLY a valid JSON object matching this schema:
{
  "answer": "string (the direct text response)",
  "topic": "loan | repayment | payout | account | id_check | other",
  "actions": [
    {"kind": "choose_topic | open_screen | open_ticket", "label": "Label", "value": "value"}
  ]
}
"""

_KNOWN_APP_ROUTES = (
    "/home",
    "/loans",
    "/loans/detail",
    "/loans/activity",
    "/borrow",
    "/offer",
    "/applications",
    "/account",
    "/account/level",
    "/account/payments",
    "/account/security",
    "/account/invite",
    "/settings",
    "/notifications",
    "/help",
    "/help/chat",
    "/verify",
)


def _is_valid_route(route: str) -> bool:
    if not route:
        return False
    clean = route.strip()
    if not clean.startswith("/") or clean.endswith("/") or "//" in clean:
        return False
    if ".." in clean.split("/") or "?" in clean or "#" in clean:
        return False
    if any(ch.isspace() for ch in clean):
        return False
    return any(clean == known or clean.startswith(f"{known}/") for known in _KNOWN_APP_ROUTES)


class _GraphState(TypedDict):
    query: str
    history_summary: str
    context_text: str
    relevant_articles: list[KnowledgeArticle]
    llm_output: str
    result: LlmGenerationResult | None


class LangGraphGroqLlmGateway(AssistantLlmGateway):
    """LangGraph-driven LLM gateway using Groq."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str | None = None,
        temperature: float = 0.1,
    ) -> None:
        self._api_key = api_key or os.getenv("GROQ_API_KEY")
        self._model = model or os.getenv("GROQ_MODEL", "qwen/qwen3.8-27b")
        self._temperature = temperature
        self._graph = self._build_graph()

    def _build_graph(self) -> Any:
        builder = StateGraph(_GraphState)
        builder.add_node("prepare_context", self._node_prepare_context)
        builder.add_node("call_llm", self._node_call_llm)
        builder.add_node("parse_output", self._node_parse_output)

        builder.add_edge(START, "prepare_context")
        builder.add_edge("prepare_context", "call_llm")
        builder.add_edge("call_llm", "parse_output")
        builder.add_edge("parse_output", END)
        return builder.compile()

    def _node_prepare_context(self, state: _GraphState) -> dict[str, Any]:
        articles = state["relevant_articles"]
        context_parts: list[str] = []
        for a in articles:
            context_parts.append(f"--- Article: {a.title} (slug: {a.slug}) ---\n{a.body}\n")
        return {"context_text": "\n".join(context_parts)}

    def _node_call_llm(self, state: _GraphState) -> dict[str, Any]:
        if not self._api_key:
            return {"llm_output": ""}

        llm = ChatGroq(
            model=self._model or "qwen/qwen3.8-27b",
            api_key=cast(Any, self._api_key),
            temperature=self._temperature,
            max_tokens=650,
        )

        messages: list[SystemMessage | HumanMessage] = [
            SystemMessage(content=SYSTEM_PROMPT),
            SystemMessage(content=f"Knowledge Base Context:\n{state['context_text']}"),
        ]
        if state["history_summary"]:
            messages.append(
                SystemMessage(content=f"Prior conversation context:\n{state['history_summary']}")
            )
        messages.append(HumanMessage(content=state["query"]))

        try:
            resp = llm.invoke(messages)
            raw_content = str(resp.content)
            return {"llm_output": raw_content}
        except Exception as exc:
            logger.warning("Groq call failed, falling back: %s", exc)
            return {"llm_output": ""}

    def _node_parse_output(self, state: _GraphState) -> dict[str, Any]:
        output = state["llm_output"].strip()
        articles = state["relevant_articles"]
        sources = [a.to_source() for a in articles[:2]]

        if not output:
            # Fallback when LLM did not return output
            return {"result": self._fallback_result(state["query"], articles)}

        # Extract JSON from output
        json_str = output
        if "```json" in output:
            m = re.search(r"```json\s*(.*?)\s*```", output, re.DOTALL)
            if m:
                json_str = m.group(1)
        elif "{" in output and "}" in output:
            start = output.find("{")
            end = output.rfind("}") + 1
            json_str = output[start:end]

        try:
            data = json.loads(json_str)
            answer = str(data.get("answer") or "").strip()
            topic = data.get("topic")
            raw_actions = data.get("actions") or []

            actions: list[AssistantAction] = []
            for act in raw_actions:
                if isinstance(act, dict):
                    kind = str(act.get("kind", ""))
                    label = str(act.get("label", ""))
                    val = str(act.get("value", ""))
                    if kind == AssistantActionKind.OPEN_SCREEN and not _is_valid_route(val):
                        continue
                    if kind in (
                        AssistantActionKind.CHOOSE_TOPIC,
                        AssistantActionKind.OPEN_SCREEN,
                        AssistantActionKind.OPEN_TICKET,
                    ):
                        actions.append(AssistantAction(kind=kind, label=label, value=val))

            if not answer:
                return {"result": self._fallback_result(state["query"], articles)}

            return {
                "result": LlmGenerationResult(
                    text=answer,
                    topic=str(topic) if topic else None,
                    sources=sources,
                    actions=actions,
                )
            }
        except Exception:
            return {"result": self._fallback_result(state["query"], articles)}

    def _fallback_result(self, query: str, articles: list[KnowledgeArticle]) -> LlmGenerationResult:
        if articles:
            top = articles[0]
            summary = top.body.split("\n\n")[0]
            text = f"{top.title}\n\n{summary}"
            topic = top.topics[0] if top.topics else "other"
            return LlmGenerationResult(
                text=text,
                topic=topic,
                sources=[top.to_source()],
                actions=[
                    AssistantAction(
                        kind=AssistantActionKind.OPEN_TICKET,
                        label="Talk to a person",
                        value="",
                    )
                ],
            )

        return LlmGenerationResult(
            text="I'm here to help with your questions about loans, repayments, and ID checks.",
            topic="other",
            sources=[],
            actions=[
                AssistantAction(
                    kind=AssistantActionKind.OPEN_TICKET,
                    label="Talk to a person",
                    value="",
                )
            ],
        )

    def generate_reply(
        self,
        query: str,
        history: list[AssistantMessage],
        relevant_articles: list[KnowledgeArticle],
    ) -> LlmGenerationResult:
        # Format recent history
        hist_parts = []
        for msg in history[-4:]:
            role = "Borrower" if msg.role == AssistantRole.BORROWER else "Assistant"
            hist_parts.append(f"{role}: {msg.text}")
        history_summary = "\n".join(hist_parts)

        init_state: _GraphState = {
            "query": query,
            "history_summary": history_summary,
            "context_text": "",
            "relevant_articles": relevant_articles,
            "llm_output": "",
            "result": None,
        }

        state = self._graph.invoke(init_state)
        res = state.get("result")
        if res is not None:
            return cast(LlmGenerationResult, res)
        return self._fallback_result(query, relevant_articles)


class FallbackLlmGateway(AssistantLlmGateway):
    """Deterministic fallback gateway for tests and offline environments."""

    def generate_reply(
        self,
        query: str,
        history: list[AssistantMessage],
        relevant_articles: list[KnowledgeArticle],
    ) -> LlmGenerationResult:
        if relevant_articles:
            top = relevant_articles[0]
            first_para = top.body.split("\n\n")[0].strip()
            return LlmGenerationResult(
                text=f"{top.title}\n\n{first_para}",
                topic=top.topics[0] if top.topics else "other",
                sources=[top.to_source()],
                actions=[
                    AssistantAction(
                        kind=AssistantActionKind.OPEN_TICKET,
                        label="Talk to a person",
                        value="",
                    )
                ],
            )
        return LlmGenerationResult(
            text="I'm here to help with your questions about loans, repayments, and ID checks.",
            topic="other",
            sources=[],
            actions=[
                AssistantAction(
                    kind=AssistantActionKind.OPEN_TICKET,
                    label="Talk to a person",
                    value="",
                )
            ],
        )
