"""Map application and domain errors to HTTP responses.

Starlette picks the handler registered for the closest class in the exception's MRO, so a
subclass mapping (for example `StateConflict` -> 409) wins over its base (`DomainError` -> 422).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from lending.shared.application.errors import (
    CodedError,
    Conflict,
    IdempotencyConflict,
    InvalidRequest,
    NotFound,
    PermissionDenied,
)
from lending.shared.domain.model import DomainError, StateConflict
from lending.shared.presentation.auth import AuthenticationRequired

# exception type -> (HTTP status, machine-readable error code)
ERROR_MAP: dict[type[Exception], tuple[int, str]] = {
    AuthenticationRequired: (401, "authentication_required"),
    PermissionDenied: (403, "permission_denied"),
    NotFound: (404, "not_found"),
    Conflict: (409, "conflict"),
    IdempotencyConflict: (409, "idempotency_conflict"),
    StateConflict: (409, "state_conflict"),
    DomainError: (422, "domain_rule_violation"),
    InvalidRequest: (422, "invalid_request"),
}


_LOCATIONS = frozenset({"body", "query", "path", "header", "cookie"})
# pydantic error type -> plain message; `{...}` names come from the error's context.
_MESSAGES: dict[str, str] = {
    "missing": "This field is required.",
    "extra_forbidden": "This field is not allowed.",
    "string_too_long": "Use at most {max_length} characters.",
    "string_too_short": "Use at least {min_length} characters.",
    "too_long": "Use at most {max_length} items.",
    "too_short": "Use at least {min_length} items.",
    "string_type": "Enter text.",
    "string_pattern_mismatch": "This is not in the expected format.",
    "bool_type": "Choose true or false.",
    "bool_parsing": "Choose true or false.",
    "int_type": "Enter a whole number.",
    "int_parsing": "Enter a whole number.",
    "int_from_float": "Enter a whole number.",
    "float_type": "Enter a number.",
    "float_parsing": "Enter a number.",
    "greater_than": "Enter a number above {gt}.",
    "greater_than_equal": "Enter {ge} or more.",
    "less_than": "Enter a number below {lt}.",
    "less_than_equal": "Enter {le} or less.",
    "enum": "Choose one of the offered options.",
    "literal_error": "Choose one of the offered options.",
    "model_type": "This must be an object.",
    "model_attributes_type": "This must be an object.",
    "dict_type": "This must be an object.",
    "list_type": "This must be a list.",
    "json_invalid": "The request body is not valid JSON.",
    "uuid_parsing": "This is not a valid id.",
    "uuid_type": "This is not a valid id.",
    "date_from_datetime_parsing": "Enter a date as YYYY-MM-DD.",
    "date_parsing": "Enter a date as YYYY-MM-DD.",
}
_FALLBACK_MESSAGE = "This value is not accepted."


def _field_path(loc: Sequence[Any]) -> str:
    parts = list(loc)
    if len(parts) > 1 and parts[0] in _LOCATIONS:
        parts = parts[1:]
    return ".".join(str(part) for part in parts) or "body"


def _plain(error: Mapping[str, Any]) -> str:
    """A plain message for one schema error. Never includes the submitted value."""
    template = _MESSAGES.get(str(error.get("type")), _FALLBACK_MESSAGE)
    context = error.get("ctx") or {}
    numbers = {k: v for k, v in context.items() if isinstance(v, int | float)}
    try:
        return template.format(**numbers)
    except (KeyError, IndexError):
        return _FALLBACK_MESSAGE


def _summary(fields: Sequence[str]) -> str:
    shown = ", ".join(fields[:3]) + (" and others" if len(fields) > 3 else "")
    return f"Some details were not accepted. Check {shown}."


async def _invalid_request(request: Request, exc: Exception) -> JSONResponse:
    errors = exc.errors() if isinstance(exc, RequestValidationError) else []
    fields: list[dict[str, str]] = []
    seen: set[str] = set()
    for error in errors:
        # Malformed JSON reports a character offset, not a field.
        loc = ("body",) if error.get("type") == "json_invalid" else error.get("loc", ())
        path = _field_path(loc)
        if path in seen:  # a union reports each branch; one message per field is enough
            continue
        seen.add(path)
        fields.append({"field": path, "message": _plain(error)})
    content = {
        "error": "invalid_request",
        "detail": _summary([f["field"] for f in fields] or ["the request"]),
        "fields": fields,
    }
    return JSONResponse(status_code=422, content=content)


def _body(code: str, exc: Exception) -> dict[str, object]:
    content: dict[str, object] = {"error": code, "detail": str(exc)}
    field = getattr(exc, "field", None)
    if isinstance(field, str) and field:
        content["fields"] = [{"field": field, "message": str(exc)}]
    return content


def _handler(status: int, code: str) -> object:
    async def handle(request: Request, exc: Exception) -> JSONResponse:
        return JSONResponse(status_code=status, content=_body(code, exc))

    return handle


async def _coded(request: Request, exc: Exception) -> JSONResponse:
    error = exc if isinstance(exc, CodedError) else CodedError(str(exc))
    content: dict[str, object] = {**error.extra(), **_body(error.error_code, exc)}
    return JSONResponse(status_code=error.status_code, content=content)


def install_error_handlers(app: FastAPI) -> None:
    for exc_type, (status, code) in ERROR_MAP.items():
        app.add_exception_handler(exc_type, _handler(status, code))  # type: ignore[arg-type]
    app.add_exception_handler(CodedError, _coded)
    app.add_exception_handler(RequestValidationError, _invalid_request)
