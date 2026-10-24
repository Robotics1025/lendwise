"""Map application and domain errors to HTTP responses.

Starlette picks the handler registered for the closest class in the exception's MRO, so a
subclass mapping (for example `StateConflict` -> 409) wins over its base (`DomainError` -> 422).
"""

from __future__ import annotations

from fastapi import FastAPI, Request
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


def _handler(status: int, code: str) -> object:
    async def handle(request: Request, exc: Exception) -> JSONResponse:
        return JSONResponse(status_code=status, content={"error": code, "detail": str(exc)})

    return handle


async def _coded(request: Request, exc: Exception) -> JSONResponse:
    error = exc if isinstance(exc, CodedError) else CodedError(str(exc))
    content: dict[str, object] = {**error.extra(), "error": error.error_code, "detail": str(exc)}
    return JSONResponse(status_code=error.status_code, content=content)


def install_error_handlers(app: FastAPI) -> None:
    for exc_type, (status, code) in ERROR_MAP.items():
        app.add_exception_handler(exc_type, _handler(status, code))  # type: ignore[arg-type]
    app.add_exception_handler(CodedError, _coded)
