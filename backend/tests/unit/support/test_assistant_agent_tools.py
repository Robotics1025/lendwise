"""Unit tests for the rebuilt agentic support assistant tools and gateways."""

from __future__ import annotations

import json
from types import SimpleNamespace
from typing import Any

import pytest
from langchain_core.messages import AIMessage, ToolMessage

from lending.support.application.assistant_ports import KnowledgeArticle
from lending.support.domain.assistant import AssistantActionKind
from lending.support.infrastructure.assistant_llm import (
    FallbackLlmGateway,
    GeminiAgentLlmGateway,
    LangGraphGroqLlmGateway,
    build_assistant_llm_from_env,
)


class _FakeToolbox:
    def __init__(self) -> None:
        self.called: list[tuple[str, dict[str, Any]]] = []

    def get_my_loans(self) -> dict[str, Any]:
        self.called.append(("get_my_loans", {}))
        return {
            "loans": [
                {
                    "short_ref": "LN-B974337C",
                    "status": "active",
                    "principal_formatted": "UGX 200,000",
                    "balance_formatted": "UGX 205,875",
                }
            ]
        }

    def get_my_repayment_breakdown(self) -> dict[str, Any]:
        self.called.append(("get_my_repayment_breakdown", {}))
        return {
            "has_active_loan": True,
            "short_ref": "LN-B974337C",
            "currency": "UGX",
            "balance": "205875",
            "balance_formatted": "UGX 205,875",
            "paid": "0",
            "paid_formatted": "UGX 0",
            "days_overdue": 0,
            "amount_overdue": "0",
            "amount_overdue_formatted": "UGX 0",
            "next_due_date": "2027-01-07",
            "next_due_date_formatted": "7 Jan 2027",
            "next_due_amount": "68625",
            "next_due_amount_formatted": "UGX 68,625",
            "instalments": [
                {
                    "number": 1,
                    "due_date": "2027-01-07",
                    "due_date_formatted": "7 Jan 2027",
                    "amount": "68625",
                    "amount_formatted": "UGX 68,625",
                    "status": "due",
                },
                {
                    "number": 2,
                    "due_date": "2027-01-14",
                    "due_date_formatted": "14 Jan 2027",
                    "amount": "68625",
                    "amount_formatted": "UGX 68,625",
                    "status": "due",
                },
                {
                    "number": 3,
                    "due_date": "2027-01-21",
                    "due_date_formatted": "21 Jan 2027",
                    "amount": "68625",
                    "amount_formatted": "UGX 68,625",
                    "status": "due",
                },
            ],
        }

    def get_my_borrowing_limit(self) -> dict[str, Any]:
        self.called.append(("get_my_borrowing_limit", {}))
        return {
            "level": 2,
            "status": "active",
            "limit": "200000",
            "limit_formatted": "UGX 200,000",
            "next_limit": "400000",
            "next_limit_formatted": "UGX 400,000",
            "how_to_increase": "Repay on time to unlock UGX 400,000",
        }

    def get_my_applications(self) -> dict[str, Any]:
        self.called.append(("get_my_applications", {}))
        return {
            "applications": [
                {
                    "short_ref": "APP-B974337C",
                    "status": "approved",
                    "amount_formatted": "UGX 200,000",
                    "offer": {
                        "expires_at_formatted": "1 Jan 2027, 19:52",
                        "instalments": [
                            {
                                "number": 1,
                                "due_date_formatted": "7 Jan 2027",
                                "amount_formatted": "UGX 68,625",
                            }
                        ],
                    },
                }
            ]
        }

    def get_my_account_overview(self) -> dict[str, Any]:
        self.called.append(("get_my_account_overview", {}))
        return {"identity_status": "verified", "open_tickets_count": 1, "rejection_reason": None}

    def search_help_articles(self, query: str) -> list[dict[str, str]]:
        self.called.append(("search_help_articles", {"query": query}))
        return [{"slug": "repay-weekly", "title": "Weekly repayments", "body": "Pay weekly."}]

    def create_support_ticket(self, category: str, subject: str, message: str) -> dict[str, str]:
        self.called.append(
            (
                "create_support_ticket",
                {"category": category, "subject": subject, "message": message},
            )
        )
        return {"ticket_id": "tkt-123", "reference": "LW-ABC123"}


def test_gemini_gateway_calls_repayment_tool_and_filters_bad_routes() -> None:
    calls: list[Any] = []

    class _FakeModels:
        def generate_content(self, *, model: str, contents: Any, config: Any) -> Any:
            calls.append((model, len(contents)))
            if len(calls) == 1:
                return SimpleNamespace(
                    function_calls=[SimpleNamespace(name="get_my_repayment_breakdown", args={})],
                    candidates=[SimpleNamespace(content=SimpleNamespace(role="model", parts=[]))],
                    text=None,
                )
            reply = {
                "answer": (
                    "**Next payment:** UGX 68,625 due 7 Jan 2027.\n"
                    "- Week 1 (7 Jan 2027): UGX 68,625"
                ),
                "topic": "repayment",
                "actions": [
                    {"kind": "open_screen", "label": "View loan", "value": "/loans"},
                    {"kind": "open_screen", "label": "Bad", "value": "/admin/secrets"},
                ],
            }
            return SimpleNamespace(function_calls=[], candidates=[], text=json.dumps(reply))

    fake_client = SimpleNamespace(models=_FakeModels())
    toolbox = _FakeToolbox()
    gateway = GeminiAgentLlmGateway(client=fake_client, model="gemini-2.5-flash")

    result = gateway.generate_reply(
        query="What amount should I pay weekly?",
        history=[],
        relevant_articles=[],
        toolbox=toolbox,
    )

    assert toolbox.called == [("get_my_repayment_breakdown", {})]
    assert "UGX 68,625" in result.text
    assert "**" not in result.text
    assert result.topic == "repayment"
    assert [a.value for a in (result.actions or [])] == ["/loans"]


def test_groq_langgraph_gateway_executes_tools_and_attaches_ticket_id() -> None:
    seen_tool_messages: list[ToolMessage] = []

    class _FakeBound:
        def __init__(self) -> None:
            self.step = 0

        def invoke(self, messages: list[Any]) -> AIMessage:
            self.step += 1
            if self.step == 1:
                return AIMessage(
                    content="",
                    tool_calls=[
                        {"id": "call_1", "name": "get_my_loans", "args": {}},
                        {
                            "id": "call_2",
                            "name": "create_support_ticket",
                            "args": {
                                "category": "payout",
                                "subject": "Check payout",
                                "message": "Please check my payout status.",
                            },
                        },
                    ],
                )
            seen_tool_messages.extend(m for m in messages if isinstance(m, ToolMessage))
            return AIMessage(
                content=json.dumps(
                    {
                        "answer": "I checked LN-B974337C and opened ticket LW-ABC123 for our team.",
                        "topic": "payout",
                        "actions": [
                            {"kind": "open_screen", "label": "My loans", "value": "/loans"},
                        ],
                    }
                )
            )

    class _FakeChatModel:
        def __init__(self) -> None:
            self.bound = _FakeBound()

        def bind_tools(self, tools: list[Any]) -> _FakeBound:
            assert len(tools) == 7
            return self.bound

    toolbox = _FakeToolbox()
    gateway = LangGraphGroqLlmGateway(chat_model=_FakeChatModel())

    result = gateway.generate_reply(
        query="Please open a ticket to check my loan payout",
        history=[],
        relevant_articles=[],
        toolbox=toolbox,
    )

    assert [name for name, _ in toolbox.called] == ["get_my_loans", "create_support_ticket"]
    assert len(seen_tool_messages) == 2
    assert result.handoff_ticket_id == "tkt-123"
    assert "LN-B974337C" in result.text
    assert result.topic == "payout"


def test_fallback_gateway_answers_weekly_limit_and_application_from_live_tools() -> None:
    gateway = FallbackLlmGateway()
    toolbox = _FakeToolbox()
    kb = [
        KnowledgeArticle(slug="repay", title="Repaying", topics=["repayment"], body="Pay weekly.")
    ]

    repay = gateway.generate_reply(
        query="What amount should I pay weekly on my running loan?",
        history=[],
        relevant_articles=kb,
        toolbox=toolbox,
    )
    assert "LN-B974337C" in repay.text
    assert "UGX 68,625" in repay.text
    assert "7 Jan 2027" in repay.text
    assert "Week 1" in repay.text and "Week 3" in repay.text
    assert [a.slug for a in (repay.sources or [])] == ["repay"]
    assert any(
        a.kind == AssistantActionKind.OPEN_SCREEN and a.value == "/loans"
        for a in (repay.actions or [])
    )

    limit = gateway.generate_reply(
        query="What is my borrowing limit and level?",
        history=[],
        relevant_articles=[],
        toolbox=toolbox,
    )
    assert "Level 2" in limit.text and "UGX 200,000" in limit.text and "UGX 400,000" in limit.text

    apps = gateway.generate_reply(
        query="Is my loan application approved?",
        history=[],
        relevant_articles=[],
        toolbox=toolbox,
    )
    assert "approved" in apps.text.lower() and "UGX 200,000" in apps.text


def test_build_assistant_llm_from_env_priority(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("GEMINI_API_KEY", "GOOGLE_API_KEY", "GROQ_API_KEY"):
        monkeypatch.delenv(name, raising=False)
    assert isinstance(build_assistant_llm_from_env(), FallbackLlmGateway)

    monkeypatch.setenv("GROQ_API_KEY", "gsk_test")
    assert isinstance(build_assistant_llm_from_env(), LangGraphGroqLlmGateway)

    monkeypatch.setenv("GEMINI_API_KEY", "AIza_test")
    assert isinstance(build_assistant_llm_from_env(), GeminiAgentLlmGateway)
