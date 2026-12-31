"""Agentic support assistant: Google GenAI SDK, LangGraph/Groq tool calling, and fallback."""

from __future__ import annotations

import json
import logging
import os
import re
from typing import Any, TypedDict, cast

from google import genai
from google.genai import types as genai_types
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_core.tools import StructuredTool
from langchain_groq import ChatGroq
from langgraph.graph import END, START, StateGraph
from pydantic import BaseModel, Field

from lending.support.application.assistant_ports import (
    AssistantLlmGateway,
    BorrowerAssistantToolbox,
    KnowledgeArticle,
    LlmGenerationResult,
)
from lending.support.application.assistant_service import redact
from lending.support.domain.assistant import (
    AssistantAction,
    AssistantActionKind,
    AssistantMessage,
    AssistantRole,
)

logger = logging.getLogger(__name__)

DEFAULT_GEMINI_MODEL = "gemini-2.5-flash"
DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile"
MAX_TOOL_STEPS = 6

SYSTEM_PROMPT = """You are LendWise Support Assistant for a digital lending platform in Uganda.
Borrowers borrow money via mobile/web and receive payouts through MTN MoMo or Airtel Money.

Your job:
1. For ANY personal question about the borrower's loans, weekly payment schedule, balance,
   due dates, overdue status, borrowing limit, level, loan applications, offers, ID verification,
   or open support tickets, ALWAYS call the appropriate account tool first before answering.
   Never guess figures, dates, or statuses.
2. For general policy, fee, mobile money, security, or referral questions, call
   `search_help_articles` or rely strictly on the provided knowledge base articles.
   Do not invent fees, limits, or policies.
3. Only call `create_support_ticket` when the borrower explicitly asks to contact/escalate to
   admin/staff or reports a dispute, fraud, unreadable ID, or payout problem needing human help.
4. Keep answers clear, well-structured, concise, and courteous (1-3 short paragraphs or clean
   bullet lines). Format money as "UGX 68,625" and dates clearly (e.g. "7 Jan 2027").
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
   no "#" headings, no tables. For weekly schedules or steps, put each item on its own line
   starting with "- ".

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

_REPAYMENT_KEYWORDS = (
    "weekly",
    "week",
    "repay",
    "repayment",
    "installment",
    "instalment",
    "schedule",
    "balance",
    "owe",
    "owing",
    "due",
    "pay next",
    "how much should i pay",
    "what amount should i pay",
    "running loan",
    "active loan",
    "overdue",
    "late fee",
)
_LIMIT_KEYWORDS = (
    "limit",
    "level",
    "how much can i borrow",
    "eligible",
    "qualify",
    "increase",
    "upgrade",
    "tier",
)
_APPLICATION_KEYWORDS = (
    "application",
    "applied",
    "request",
    "offer",
    "approved",
    "pending",
    "review",
    "rejected",
)
_ACCOUNT_KEYWORDS = (
    "id check",
    "identity",
    "verify",
    "verified",
    "verification",
    "kyc",
    "ticket",
    "account status",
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


def _scrub_tool_value(value: Any) -> Any:
    if isinstance(value, str):
        return redact(value)
    if isinstance(value, list):
        return [_scrub_tool_value(item) for item in value]
    if isinstance(value, dict):
        return {str(k): _scrub_tool_value(v) for k, v in value.items()}
    return value


def _clean_plain_text(text: str) -> str:
    cleaned = text.replace("**", "").replace("__", "")
    cleaned = re.sub(r"(?m)^#{1,6}\s+", "", cleaned)
    return cleaned.strip()


def _format_history(history: list[AssistantMessage]) -> str:
    parts: list[str] = []
    for msg in history[-6:]:
        role = "Borrower" if msg.role == AssistantRole.BORROWER else "Assistant"
        parts.append(f"{role}: {msg.text}")
    return "\n".join(parts)


def _articles_context(articles: list[KnowledgeArticle]) -> str:
    parts: list[str] = []
    for a in articles:
        parts.append(f"--- Article: {a.title} (slug: {a.slug}) ---\n{a.body}\n")
    return "\n".join(parts)


def _gemini_tool() -> genai_types.Tool:
    declarations = [
        genai_types.FunctionDeclaration(
            name="get_my_loans",
            description="Get all of the signed-in borrower's loans, statuses, and amounts.",
            parameters_json_schema={"type": "object", "properties": {}},
        ),
        genai_types.FunctionDeclaration(
            name="get_my_repayment_breakdown",
            description=(
                "Get the signed-in borrower's active/running loan weekly repayment schedule, "
                "exact next weekly amount due, due dates, paid total, remaining balance, and "
                "overdue status."
            ),
            parameters_json_schema={"type": "object", "properties": {}},
        ),
        genai_types.FunctionDeclaration(
            name="get_my_borrowing_limit",
            description=(
                "Get the signed-in borrower's current borrowing level, limit, next level limit, "
                "pricing terms, and how to increase their limit."
            ),
            parameters_json_schema={"type": "object", "properties": {}},
        ),
        genai_types.FunctionDeclaration(
            name="get_my_applications",
            description=(
                "Get the signed-in borrower's recent loan applications, decisions, approved "
                "offers, expiry times, and quoted weekly instalments."
            ),
            parameters_json_schema={"type": "object", "properties": {}},
        ),
        genai_types.FunctionDeclaration(
            name="get_my_account_overview",
            description=(
                "Get the signed-in borrower's ID verification status, review outcome, and open "
                "support ticket summary."
            ),
            parameters_json_schema={"type": "object", "properties": {}},
        ),
        genai_types.FunctionDeclaration(
            name="search_help_articles",
            description="Search LendWise help center articles for policies, fees, and guides.",
            parameters_json_schema={
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Search keywords for the policy or help question.",
                    }
                },
                "required": ["query"],
            },
        ),
        genai_types.FunctionDeclaration(
            name="create_support_ticket",
            description=(
                "Open a real support ticket for the human admin team. Call ONLY when the "
                "borrower explicitly wants human support or reports a dispute/issue needing staff."
            ),
            parameters_json_schema={
                "type": "object",
                "properties": {
                    "category": {
                        "type": "string",
                        "description": "One of: loan, repayment, payout, account, id_check, other.",
                    },
                    "subject": {
                        "type": "string",
                        "description": "Short summary subject (5-80 characters).",
                    },
                    "message": {
                        "type": "string",
                        "description": "Clear description of the issue for staff.",
                    },
                },
                "required": ["category", "subject", "message"],
            },
        ),
    ]
    return genai_types.Tool(function_declarations=declarations)


class _EmptyArgs(BaseModel):
    pass


class _SearchArgs(BaseModel):
    query: str = Field(description="Search keywords for the policy or help question.")


class _TicketArgs(BaseModel):
    category: str = Field(description="One of: loan, repayment, payout, account, id_check, other.")
    subject: str = Field(description="Short summary subject (5-80 characters).")
    message: str = Field(description="Clear description of the issue for staff.")


def _execute_tool(
    toolbox: BorrowerAssistantToolbox,
    name: str,
    args: dict[str, Any],
    created_tickets: list[str],
) -> dict[str, Any]:
    """Execute one borrower-scoped tool safely and redact PII before returning to an LLM."""
    try:
        if name == "get_my_loans":
            result: Any = toolbox.get_my_loans()
        elif name == "get_my_repayment_breakdown":
            result = toolbox.get_my_repayment_breakdown()
        elif name == "get_my_borrowing_limit":
            result = toolbox.get_my_borrowing_limit()
        elif name == "get_my_applications":
            result = toolbox.get_my_applications()
        elif name == "get_my_account_overview":
            result = toolbox.get_my_account_overview()
        elif name == "search_help_articles":
            query = str(args.get("query") or "").strip()
            if not query:
                return {"error": "query is required"}
            result = {"articles": toolbox.search_help_articles(query)}
        elif name == "create_support_ticket":
            category = str(args.get("category") or "other").strip().lower()
            if category not in {"loan", "repayment", "payout", "account", "id_check", "other"}:
                category = "other"
            subject = str(args.get("subject") or "Support request").strip()[:120]
            message = str(args.get("message") or "").strip()[:2000]
            if not message:
                return {"error": "message is required"}
            created = toolbox.create_support_ticket(category, subject, message)
            ticket_id = created.get("ticket_id")
            if ticket_id:
                created_tickets.append(str(ticket_id))
            result = created
        else:
            return {"error": f"unknown tool: {name}"}
    except Exception as exc:
        logger.warning("Assistant tool %s failed: %s", name, type(exc).__name__)
        return {"error": f"Tool {name} is temporarily unavailable."}
    scrubbed = _scrub_tool_value(result)
    return scrubbed if isinstance(scrubbed, dict) else {"result": scrubbed}


def _langchain_tools(
    toolbox: BorrowerAssistantToolbox,
    created_tickets: list[str],
) -> list[StructuredTool]:
    return [
        StructuredTool.from_function(
            func=lambda: json.dumps(_execute_tool(toolbox, "get_my_loans", {}, created_tickets)),
            name="get_my_loans",
            description="Get all of the signed-in borrower's loans, statuses, and amounts.",
            args_schema=_EmptyArgs,
        ),
        StructuredTool.from_function(
            func=lambda: json.dumps(
                _execute_tool(toolbox, "get_my_repayment_breakdown", {}, created_tickets)
            ),
            name="get_my_repayment_breakdown",
            description=(
                "Get the signed-in borrower's active loan weekly repayment schedule, exact next "
                "weekly payment due, due dates, balance remaining, and overdue status."
            ),
            args_schema=_EmptyArgs,
        ),
        StructuredTool.from_function(
            func=lambda: json.dumps(
                _execute_tool(toolbox, "get_my_borrowing_limit", {}, created_tickets)
            ),
            name="get_my_borrowing_limit",
            description=(
                "Get the signed-in borrower's current borrowing level, limit, next level limit, "
                "pricing terms, and how to increase their limit."
            ),
            args_schema=_EmptyArgs,
        ),
        StructuredTool.from_function(
            func=lambda: json.dumps(
                _execute_tool(toolbox, "get_my_applications", {}, created_tickets)
            ),
            name="get_my_applications",
            description=(
                "Get the signed-in borrower's recent loan applications, offers, expiry times, "
                "and quoted weekly instalments."
            ),
            args_schema=_EmptyArgs,
        ),
        StructuredTool.from_function(
            func=lambda: json.dumps(
                _execute_tool(toolbox, "get_my_account_overview", {}, created_tickets)
            ),
            name="get_my_account_overview",
            description="Get the borrower's ID verification status and open support tickets.",
            args_schema=_EmptyArgs,
        ),
        StructuredTool.from_function(
            func=lambda query: json.dumps(
                _execute_tool(toolbox, "search_help_articles", {"query": query}, created_tickets)
            ),
            name="search_help_articles",
            description="Search LendWise help center articles for policies, fees, and guides.",
            args_schema=_SearchArgs,
        ),
        StructuredTool.from_function(
            func=lambda category, subject, message: json.dumps(
                _execute_tool(
                    toolbox,
                    "create_support_ticket",
                    {"category": category, "subject": subject, "message": message},
                    created_tickets,
                )
            ),
            name="create_support_ticket",
            description=(
                "Open a real support ticket for human admins ONLY when the borrower explicitly "
                "asks for human help or reports a dispute/issue needing staff."
            ),
            args_schema=_TicketArgs,
        ),
    ]


def _default_ticket_action() -> AssistantAction:
    return AssistantAction(
        kind=AssistantActionKind.OPEN_TICKET,
        label="Talk to a person",
        value="",
    )


def _format_repayment_fallback(
    breakdown: dict[str, Any],
    sources: list[Any],
) -> LlmGenerationResult | None:
    if not breakdown.get("has_active_loan"):
        return LlmGenerationResult(
            text=(
                "You don't have an active running loan right now, so nothing is due weekly.\n\n"
                "Open My loans to view past or archived loans, or request a new loan from Home."
            ),
            topic="repayment",
            sources=sources,
            actions=[
                AssistantAction(
                    kind=AssistantActionKind.OPEN_SCREEN,
                    label="My loans",
                    value="/loans",
                ),
                AssistantAction(
                    kind=AssistantActionKind.OPEN_SCREEN,
                    label="Borrow",
                    value="/borrow",
                ),
                _default_ticket_action(),
            ],
        )

    ref = breakdown.get("short_ref") or "your active loan"
    currency = breakdown.get("currency") or "UGX"
    balance = breakdown.get("balance_formatted") or f"{currency} {breakdown.get('balance', '0')}"
    paid = breakdown.get("paid_formatted") or f"{currency} {breakdown.get('paid', '0')}"
    lines = [f"Here is the repayment schedule for {ref}:"]
    if breakdown.get("next_due_amount_formatted") and breakdown.get("next_due_date_formatted"):
        lines.append(
            f"Next payment: {breakdown['next_due_amount_formatted']} due "
            f"{breakdown['next_due_date_formatted']}."
        )
    elif breakdown.get("next_due_amount_formatted"):
        lines.append(f"Next payment: {breakdown['next_due_amount_formatted']}.")
    days_overdue = int(breakdown.get("days_overdue") or 0)
    if days_overdue > 0:
        overdue_fmt = breakdown.get("amount_overdue_formatted") or ""
        suffix = f" ({overdue_fmt} overdue)" if overdue_fmt else ""
        lines.append(f"Status: {days_overdue} day(s) overdue{suffix}.")
    lines.append(f"Paid so far: {paid}. Remaining balance: {balance}.")
    instalments = breakdown.get("instalments") or []
    if instalments:
        lines.append("")
        lines.append("Weekly schedule:")
        for item in instalments:
            if not isinstance(item, dict):
                continue
            num = item.get("number")
            due = item.get("due_date_formatted") or item.get("due_date") or ""
            amt = item.get("amount_formatted") or f"{currency} {item.get('amount', '0')}"
            status = str(item.get("status") or "due").capitalize()
            lines.append(f"- Week {num} ({due}): {amt} — {status}")
    return LlmGenerationResult(
        text="\n".join(lines),
        topic="repayment",
        sources=sources,
        actions=[
            AssistantAction(
                kind=AssistantActionKind.OPEN_SCREEN,
                label="View loan & pay",
                value="/loans",
            ),
            _default_ticket_action(),
        ],
    )


def _format_limit_fallback(limit: dict[str, Any], sources: list[Any]) -> LlmGenerationResult:
    level = limit.get("level")
    current = limit.get("limit_formatted") or f"UGX {limit.get('limit', '0')}"
    nxt = limit.get("next_limit_formatted")
    how = limit.get("how_to_increase")
    status = limit.get("status") or "active"
    lines = [
        f"You are currently on Level {level} with a borrowing limit of {current}."
        if level is not None
        else f"Your current borrowing limit is {current}."
    ]
    if status == "frozen":
        lines.append("Your limit is currently frozen until your overdue loan is repaid.")
    elif nxt:
        lines.append(f"Next level limit: {nxt}.")
    if how:
        lines.append(str(how))
    return LlmGenerationResult(
        text="\n\n".join(lines),
        topic="loan",
        sources=sources,
        actions=[
            AssistantAction(
                kind=AssistantActionKind.OPEN_SCREEN,
                label="See my level",
                value="/account/level",
            ),
            AssistantAction(
                kind=AssistantActionKind.OPEN_SCREEN,
                label="Borrow",
                value="/borrow",
            ),
            _default_ticket_action(),
        ],
    )


def _format_applications_fallback(
    apps_data: dict[str, Any],
    sources: list[Any],
) -> LlmGenerationResult:
    items = apps_data.get("applications") or []
    if not items:
        return LlmGenerationResult(
            text="You don't have any loan applications yet. Tap Borrow from Home to start one.",
            topic="loan",
            sources=sources,
            actions=[
                AssistantAction(
                    kind=AssistantActionKind.OPEN_SCREEN,
                    label="Borrow",
                    value="/borrow",
                ),
                _default_ticket_action(),
            ],
        )
    latest = items[0]
    status = str(latest.get("status") or "unknown")
    amount = latest.get("amount_formatted") or latest.get("amount") or ""
    lines = [f"Your latest application ({latest.get('short_ref', '')}) for {amount}: {status}."]
    offer = latest.get("offer")
    if isinstance(offer, dict):
        exp = offer.get("expires_at_formatted") or offer.get("expires_at")
        if exp:
            lines.append(f"Offer expires: {exp}.")
        weekly = offer.get("instalments") or []
        if weekly:
            lines.append("Quoted weekly payments:")
            for inst in weekly:
                if isinstance(inst, dict):
                    lines.append(
                        f"- Week {inst.get('number')} ({inst.get('due_date_formatted', '')}): "
                        f"{inst.get('amount_formatted', '')}"
                    )
    route = "/offer" if status == "approved" else "/applications"
    label = "View offer" if status == "approved" else "My applications"
    return LlmGenerationResult(
        text="\n".join(lines),
        topic="loan",
        sources=sources,
        actions=[
            AssistantAction(kind=AssistantActionKind.OPEN_SCREEN, label=label, value=route),
            _default_ticket_action(),
        ],
    )


def _format_account_fallback(
    overview: dict[str, Any],
    sources: list[Any],
) -> LlmGenerationResult:
    id_status = str(overview.get("identity_status") or "not_started").replace("_", " ")
    open_tickets = int(overview.get("open_tickets_count") or 0)
    lines = [f"Your ID verification status is: {id_status}."]
    reason = overview.get("rejection_reason")
    if reason:
        lines.append(f"Review note: {reason}")
    if open_tickets > 0:
        lines.append(f"You have {open_tickets} open support ticket(s).")
    route = "/verify" if id_status in {"not started", "in progress", "rejected"} else "/account"
    label = "Verify ID" if route == "/verify" else "My account"
    return LlmGenerationResult(
        text="\n\n".join(lines),
        topic="id_check" if route == "/verify" else "account",
        sources=sources,
        actions=[
            AssistantAction(kind=AssistantActionKind.OPEN_SCREEN, label=label, value=route),
            _default_ticket_action(),
        ],
    )


def _matches_any(query: str, keywords: tuple[str, ...]) -> bool:
    return any(re.search(rf"\b{re.escape(k)}\b", query) for k in keywords)


def _account_aware_fallback(
    query: str,
    articles: list[KnowledgeArticle],
    toolbox: BorrowerAssistantToolbox | None = None,
) -> LlmGenerationResult:
    q = query.lower()
    sources = [a.to_source() for a in articles[:2]]
    if toolbox is not None:
        try:
            if _matches_any(q, _REPAYMENT_KEYWORDS):
                res = _format_repayment_fallback(toolbox.get_my_repayment_breakdown(), sources)
                if res is not None:
                    return res
            if _matches_any(q, _LIMIT_KEYWORDS):
                return _format_limit_fallback(toolbox.get_my_borrowing_limit(), sources)
            if _matches_any(q, _APPLICATION_KEYWORDS):
                return _format_applications_fallback(toolbox.get_my_applications(), sources)
            if _matches_any(q, _ACCOUNT_KEYWORDS):
                return _format_account_fallback(toolbox.get_my_account_overview(), sources)
        except Exception as exc:
            logger.warning("Account-aware fallback failed: %s", type(exc).__name__)

    if articles:
        top = articles[0]
        summary = top.body.split("\n\n")[0].strip()
        topic = top.topics[0] if top.topics else "other"
        return LlmGenerationResult(
            text=f"{top.title}\n\n{summary}",
            topic=topic,
            sources=[top.to_source()],
            actions=[_default_ticket_action()],
        )

    return LlmGenerationResult(
        text="I'm here to help with your loans, weekly repayment schedule, limit, and ID check.",
        topic="other",
        sources=[],
        actions=[_default_ticket_action()],
    )


def _parse_agent_json(
    output: str,
    query: str,
    articles: list[KnowledgeArticle],
    toolbox: BorrowerAssistantToolbox | None = None,
    created_tickets: list[str] | None = None,
) -> LlmGenerationResult:
    raw = output.strip()
    sources = [a.to_source() for a in articles[:2]]
    if not raw:
        return _account_aware_fallback(query, articles, toolbox)

    json_str = raw
    if "```json" in raw:
        m = re.search(r"```json\s*(.*?)\s*```", raw, re.DOTALL)
        if m:
            json_str = m.group(1)
    elif "{" in raw and "}" in raw:
        start = raw.find("{")
        end = raw.rfind("}") + 1
        json_str = raw[start:end]

    try:
        data = json.loads(json_str)
        answer = _clean_plain_text(str(data.get("answer") or ""))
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
            return _account_aware_fallback(query, articles, toolbox)
        ticket_id = created_tickets[-1] if created_tickets else None
        return LlmGenerationResult(
            text=answer,
            topic=str(topic) if topic else None,
            sources=sources,
            actions=actions,
            handoff_ticket_id=ticket_id,
        )
    except Exception:
        return _account_aware_fallback(query, articles, toolbox)


class GeminiAgentLlmGateway(AssistantLlmGateway):
    """Agentic gateway built on the official Google GenAI SDK (`google-genai`)."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str | None = None,
        temperature: float = 0.1,
        client: Any = None,
    ) -> None:
        self._api_key = api_key or os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
        self._model = model or os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL)
        self._temperature = temperature
        self._client = client

    def _get_client(self) -> Any:
        if self._client is not None:
            return self._client
        if not self._api_key:
            return None
        self._client = genai.Client(api_key=self._api_key)
        return self._client

    def generate_reply(
        self,
        query: str,
        history: list[AssistantMessage],
        relevant_articles: list[KnowledgeArticle],
        toolbox: BorrowerAssistantToolbox | None = None,
    ) -> LlmGenerationResult:
        client = self._get_client()
        if client is None:
            return _account_aware_fallback(query, relevant_articles, toolbox)

        created_tickets: list[str] = []
        history_summary = _format_history(history)
        context_text = _articles_context(relevant_articles)
        user_parts = []
        if context_text:
            user_parts.append(f"Relevant Knowledge Base Articles:\n{context_text}")
        if history_summary:
            user_parts.append(f"Prior conversation:\n{history_summary}")
        user_parts.append(f"Borrower question: {query}")

        contents: list[Any] = [
            genai_types.Content(
                role="user",
                parts=[genai_types.Part.from_text(text="\n\n".join(user_parts))],
            )
        ]
        tools = [_gemini_tool()] if toolbox is not None else []
        config = genai_types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            tools=cast(Any, tools) if tools else None,
            automatic_function_calling=genai_types.AutomaticFunctionCallingConfig(disable=True)
            if tools
            else None,
            temperature=self._temperature,
            max_output_tokens=900,
        )

        try:
            for _ in range(MAX_TOOL_STEPS):
                response = client.models.generate_content(
                    model=self._model,
                    contents=contents,
                    config=config,
                )
                function_calls = list(getattr(response, "function_calls", None) or [])
                if not function_calls or toolbox is None:
                    raw_text = str(getattr(response, "text", None) or "")
                    return _parse_agent_json(
                        raw_text, query, relevant_articles, toolbox, created_tickets
                    )

                candidates = getattr(response, "candidates", None) or []
                if candidates and getattr(candidates[0], "content", None) is not None:
                    contents.append(candidates[0].content)

                response_parts: list[Any] = []
                for fc in function_calls:
                    name = str(getattr(fc, "name", "") or "")
                    raw_args = getattr(fc, "args", None)
                    args = dict(raw_args) if isinstance(raw_args, dict) else {}
                    tool_result = _execute_tool(toolbox, name, args, created_tickets)
                    response_parts.append(
                        genai_types.Part.from_function_response(name=name, response=tool_result)
                    )
                contents.append(genai_types.Content(role="tool", parts=response_parts))

            return _account_aware_fallback(query, relevant_articles, toolbox)
        except Exception as exc:
            logger.warning("Gemini agent call failed, falling back: %s", type(exc).__name__)
            return _account_aware_fallback(query, relevant_articles, toolbox)


class _GraphState(TypedDict):
    query: str
    history_summary: str
    context_text: str
    relevant_articles: list[KnowledgeArticle]
    messages: list[BaseMessage]
    tool_steps: int
    llm_output: str
    created_tickets: list[str]
    toolbox: BorrowerAssistantToolbox | None
    result: LlmGenerationResult | None


class LangGraphGroqLlmGateway(AssistantLlmGateway):
    """LangGraph tool-calling agent gateway using Groq."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str | None = None,
        temperature: float = 0.1,
        chat_model: Any = None,
    ) -> None:
        self._api_key = api_key or os.getenv("GROQ_API_KEY")
        self._model = model or os.getenv("GROQ_MODEL", DEFAULT_GROQ_MODEL)
        self._temperature = temperature
        self._chat_model = chat_model
        self._graph = self._build_graph()

    def _build_graph(self) -> Any:
        builder = StateGraph(_GraphState)
        builder.add_node("prepare_context", self._node_prepare_context)
        builder.add_node("call_llm", self._node_call_llm)
        builder.add_node("run_tools", self._node_run_tools)
        builder.add_node("parse_output", self._node_parse_output)

        builder.add_edge(START, "prepare_context")
        builder.add_edge("prepare_context", "call_llm")
        builder.add_conditional_edges(
            "call_llm",
            self._route_after_llm,
            {"run_tools": "run_tools", "parse_output": "parse_output"},
        )
        builder.add_edge("run_tools", "call_llm")
        builder.add_edge("parse_output", END)
        return builder.compile()

    def _route_after_llm(self, state: _GraphState) -> str:
        messages = state.get("messages") or []
        toolbox = state.get("toolbox")
        if (
            toolbox is not None
            and state.get("tool_steps", 0) < MAX_TOOL_STEPS
            and messages
            and isinstance(messages[-1], AIMessage)
            and bool(messages[-1].tool_calls)
        ):
            return "run_tools"
        return "parse_output"

    def _node_prepare_context(self, state: _GraphState) -> dict[str, Any]:
        context_text = _articles_context(state["relevant_articles"])
        messages: list[BaseMessage] = [SystemMessage(content=SYSTEM_PROMPT)]
        if context_text:
            messages.append(SystemMessage(content=f"Knowledge Base Context:\n{context_text}"))
        if state["history_summary"]:
            messages.append(
                SystemMessage(content=f"Prior conversation context:\n{state['history_summary']}")
            )
        messages.append(HumanMessage(content=state["query"]))
        return {"context_text": context_text, "messages": messages, "tool_steps": 0}

    def _get_llm(self, toolbox: BorrowerAssistantToolbox | None, tickets: list[str]) -> Any:
        base = self._chat_model
        if base is None:
            if not self._api_key:
                return None
            base = ChatGroq(
                model=self._model or DEFAULT_GROQ_MODEL,
                api_key=cast(Any, self._api_key),
                temperature=self._temperature,
                max_tokens=900,
            )
        if toolbox is not None and hasattr(base, "bind_tools"):
            return base.bind_tools(_langchain_tools(toolbox, tickets))
        return base

    def _node_call_llm(self, state: _GraphState) -> dict[str, Any]:
        toolbox = state.get("toolbox")
        tickets = state.get("created_tickets") or []
        llm = self._get_llm(toolbox, tickets)
        if llm is None:
            return {"llm_output": ""}

        try:
            resp = llm.invoke(state["messages"])
            tool_calls = getattr(resp, "tool_calls", None) or []
            if isinstance(resp, AIMessage) and tool_calls:
                return {"messages": [*state["messages"], resp], "llm_output": ""}
            raw_content = str(getattr(resp, "content", resp) or "")
            return {
                "messages": [*state["messages"], resp] if isinstance(resp, BaseMessage) else [],
                "llm_output": raw_content,
            }
        except Exception as exc:
            logger.warning("Groq call failed, falling back: %s", type(exc).__name__)
            return {"llm_output": ""}

    def _node_run_tools(self, state: _GraphState) -> dict[str, Any]:
        toolbox = state.get("toolbox")
        messages = list(state.get("messages") or [])
        tickets = list(state.get("created_tickets") or [])
        if toolbox is None or not messages or not isinstance(messages[-1], AIMessage):
            return {"tool_steps": state.get("tool_steps", 0) + 1}

        for tc in messages[-1].tool_calls:
            name = str(tc.get("name") or "")
            raw_args = tc.get("args")
            args = dict(raw_args) if isinstance(raw_args, dict) else {}
            call_id = str(tc.get("id") or name)
            result = _execute_tool(toolbox, name, args, tickets)
            messages.append(ToolMessage(content=json.dumps(result), tool_call_id=call_id))

        return {
            "messages": messages,
            "created_tickets": tickets,
            "tool_steps": state.get("tool_steps", 0) + 1,
        }

    def _node_parse_output(self, state: _GraphState) -> dict[str, Any]:
        return {
            "result": _parse_agent_json(
                state["llm_output"],
                state["query"],
                state["relevant_articles"],
                state.get("toolbox"),
                state.get("created_tickets"),
            )
        }

    def generate_reply(
        self,
        query: str,
        history: list[AssistantMessage],
        relevant_articles: list[KnowledgeArticle],
        toolbox: BorrowerAssistantToolbox | None = None,
    ) -> LlmGenerationResult:
        init_state: _GraphState = {
            "query": query,
            "history_summary": _format_history(history),
            "context_text": "",
            "relevant_articles": relevant_articles,
            "messages": [],
            "tool_steps": 0,
            "llm_output": "",
            "created_tickets": [],
            "toolbox": toolbox,
            "result": None,
        }

        state = self._graph.invoke(init_state)
        res = state.get("result")
        if res is not None:
            return cast(LlmGenerationResult, res)
        return _account_aware_fallback(query, relevant_articles, toolbox)


class FallbackLlmGateway(AssistantLlmGateway):
    """Deterministic account-aware gateway for tests and offline environments."""

    def generate_reply(
        self,
        query: str,
        history: list[AssistantMessage],
        relevant_articles: list[KnowledgeArticle],
        toolbox: BorrowerAssistantToolbox | None = None,
    ) -> LlmGenerationResult:
        return _account_aware_fallback(query, relevant_articles, toolbox)


def build_assistant_llm_from_env() -> AssistantLlmGateway:
    """Select the active support assistant LLM: Google Gemini > Groq > deterministic fallback."""
    if os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY"):
        model = os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL)
        logger.warning("Support assistant LLM: Google Gemini (%s) with live borrower tools.", model)
        return GeminiAgentLlmGateway(model=model)
    if os.getenv("GROQ_API_KEY"):
        model = os.getenv("GROQ_MODEL", DEFAULT_GROQ_MODEL)
        logger.warning("Support assistant LLM: Groq (%s) with live borrower tools.", model)
        return LangGraphGroqLlmGateway(model=model)
    logger.warning("Support assistant LLM: deterministic account-aware fallback (no API key set).")
    return FallbackLlmGateway()
