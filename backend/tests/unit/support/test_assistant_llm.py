"""Unit tests for assistant LLM route validation and output parsing."""

from __future__ import annotations

import json
import re

import pytest

from lending.support.application.assistant_ports import KnowledgeArticle
from lending.support.domain.assistant import AssistantActionKind
from lending.support.infrastructure.assistant_llm import (
    _KNOWN_APP_ROUTES,
    SYSTEM_PROMPT,
    LangGraphGroqLlmGateway,
    _is_valid_route,
)

EXPECTED_ROUTES = (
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

LEGACY_ROUTES = (
    "/loans/repay",
    "/credit/level",
    "/dashboard/home",
    "/dashboard/credit",
    "/dashboard/help",
    "/dashboard/menu",
    "/dashboard/profile",
    "/support/history",
    "/profile/settings",
    "/profile/payment-methods",
    "/loan/choose-amount",
    "/kyc/documents",
    "/invite",
)


def test_known_app_routes_match_active_router() -> None:
    assert _KNOWN_APP_ROUTES == EXPECTED_ROUTES


def test_system_prompt_lists_active_routes_only() -> None:
    match = re.search(r"Valid screens:(.*?)(?:\n\s+- )", SYSTEM_PROMPT, re.DOTALL)
    assert match is not None
    listed = tuple(token.strip() for token in match.group(1).split(",") if token.strip())
    assert listed == EXPECTED_ROUTES
    for legacy in LEGACY_ROUTES:
        assert legacy not in listed


@pytest.mark.parametrize(
    "route",
    [
        *EXPECTED_ROUTES,
        "  /home  ",
        "/loans/5b1e0c1e-0000-4000-8000-000000000001",
        "/applications/5b1e0c1e-0000-4000-8000-000000000002",
        "/verify/status",
    ],
)
def test_is_valid_route_accepts_known_routes_and_segment_subpaths(route: str) -> None:
    assert _is_valid_route(route) is True


@pytest.mark.parametrize(
    "route",
    [
        "",
        "   ",
        "home",
        "/homepage",
        "/loans-extra",
        "/accountant",
        "/settings2",
        "/helper",
        "/verify-fake",
        "/dashboard/home",
        "/dashboard/credit",
        "/dashboard/help",
        "/credit/level",
        "/profile/settings",
        "/support/history",
        "/kyc/documents",
        "/invite",
        "/loans/",
        "/loans//123",
        "/loans/../admin",
        "/home?next=https://evil.test",
        "/home#fragment",
        "/home extra",
    ],
)
def test_is_valid_route_rejects_legacy_colliding_and_unsafe_routes(route: str) -> None:
    assert _is_valid_route(route) is False


def test_parse_output_filters_invalid_open_screen_actions() -> None:
    gateway = LangGraphGroqLlmGateway(api_key=None)
    payload = {
        "answer": "You can check your loan status in the app.",
        "topic": "loan",
        "actions": [
            {"kind": "open_screen", "label": "Loans", "value": "/loans"},
            {"kind": "open_screen", "label": "Bad prefix", "value": "/homepage"},
            {"kind": "open_screen", "label": "Legacy", "value": "/dashboard/home"},
            {"kind": "open_screen", "label": "Chat", "value": "/help/chat"},
            {"kind": "open_ticket", "label": "Talk to a person", "value": ""},
        ],
    }
    state = {
        "query": "Where is my loan?",
        "history_summary": "",
        "context_text": "",
        "relevant_articles": [
            KnowledgeArticle(slug="loan-status", title="Loan status", topics=["loan"], body="...")
        ],
        "llm_output": json.dumps(payload),
        "result": None,
    }
    parsed = gateway._node_parse_output(state)  # type: ignore[arg-type]
    result = parsed["result"]
    assert [(a.kind, a.value) for a in result.actions] == [
        (AssistantActionKind.OPEN_SCREEN, "/loans"),
        (AssistantActionKind.OPEN_SCREEN, "/help/chat"),
        (AssistantActionKind.OPEN_TICKET, ""),
    ]
