"""HTTP API for support tickets (docs/api/mvp-contract.md "Support tickets", ADR 0016).

Translates requests to service calls; holds no business rules. Lengths are checked after
trimming by the domain, so the bounds here only cap the payload size.
"""

from __future__ import annotations

from typing import Annotated, Literal, Protocol, cast

from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi import status as http_status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor
from lending.support.application.service import MAX_LIMIT, SupportService
from lending.support.application.views import (
    MessageView,
    StaffTicketDetailView,
    StaffTicketPage,
    StaffTicketView,
    TicketDetailView,
    TicketList,
    TicketView,
)

me_router = APIRouter(prefix="/v1/me/support/tickets", tags=["support"])
staff_router = APIRouter(prefix="/v1/support/tickets", tags=["support"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
IdempotencyKey = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=128)]
OptionalIdempotencyKey = Annotated[
    str | None, Header(alias="Idempotency-Key", min_length=8, max_length=128)
]
NO_STORE = {"Cache-Control": "no-store"}


def get_service(request: Request) -> SupportService:
    return cast(SupportService, request.app.state.support_service)


Service = Annotated[SupportService, Depends(get_service)]


class OpenTicketBody(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    category: Literal["loan", "repayment", "payout", "account", "id_check", "other"]
    subject: str = Field(max_length=200)
    message: str = Field(max_length=4000)


class MessageBody(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    body: str = Field(max_length=4000)


class StatusBody(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    status: Literal["open", "answered", "closed"]


class _Renderable(Protocol):
    def to_dict(self) -> dict[str, object]: ...


def _render(view: object, code: int = http_status.HTTP_200_OK) -> JSONResponse:
    content = cast(_Renderable, view).to_dict()
    return JSONResponse(status_code=code, content=content, headers=NO_STORE)


# --- Borrower ------------------------------------------------------------------------------


@me_router.post("", status_code=http_status.HTTP_201_CREATED, response_model=TicketView)
def open_ticket(
    body: OpenTicketBody,
    actor: CurrentActor,
    service: Service,
    key: OptionalIdempotencyKey = None,
) -> JSONResponse:
    view = service.open_ticket(actor, body.category, body.subject, body.message, key)
    return _render(view, http_status.HTTP_201_CREATED)


@me_router.get("", response_model=TicketList)
def my_tickets(actor: CurrentActor, service: Service) -> JSONResponse:
    return _render(service.my_tickets(actor))


@me_router.get("/{ticket_id}", response_model=TicketDetailView)
def my_ticket(ticket_id: str, actor: CurrentActor, service: Service) -> JSONResponse:
    return _render(service.my_ticket(actor, ticket_id))


@me_router.post(
    "/{ticket_id}/messages", status_code=http_status.HTTP_201_CREATED, response_model=MessageView
)
def post_message(
    ticket_id: str, body: MessageBody, actor: CurrentActor, service: Service, key: IdempotencyKey
) -> JSONResponse:
    view = service.post_message(actor, ticket_id, body.body, key)
    return _render(view, http_status.HTTP_201_CREATED)


@me_router.post("/{ticket_id}/close", response_model=TicketView)
def close_ticket(ticket_id: str, actor: CurrentActor, service: Service) -> JSONResponse:
    return _render(service.close(actor, ticket_id))


# --- Staff ---------------------------------------------------------------------------------


@staff_router.get("", response_model=StaffTicketPage)
def list_tickets(
    actor: CurrentActor,
    service: Service,
    status: Annotated[str | None, Query(max_length=32)] = None,
    cursor: Annotated[str | None, Query(max_length=512)] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = 20,
) -> JSONResponse:
    return _render(service.list_tickets(actor, status=status, cursor=cursor, limit=limit))


@staff_router.get("/{ticket_id}", response_model=StaffTicketDetailView)
def ticket(ticket_id: str, actor: CurrentActor, service: Service) -> JSONResponse:
    return _render(service.ticket(actor, ticket_id))


@staff_router.post(
    "/{ticket_id}/messages", status_code=http_status.HTTP_201_CREATED, response_model=MessageView
)
def reply(
    ticket_id: str, body: MessageBody, actor: CurrentActor, service: Service, key: IdempotencyKey
) -> JSONResponse:
    view = service.reply(actor, ticket_id, body.body, key)
    return _render(view, http_status.HTTP_201_CREATED)


@staff_router.post("/{ticket_id}/status", response_model=StaffTicketView)
def set_status(
    ticket_id: str, body: StatusBody, actor: CurrentActor, service: Service, key: IdempotencyKey
) -> JSONResponse:
    return _render(service.set_status(actor, ticket_id, body.status, key))
