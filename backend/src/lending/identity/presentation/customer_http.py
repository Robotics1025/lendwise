"""HTTP API for staff reads of borrowers and the audit log (docs/api/mvp-contract.md
"Customers" and "Audit log"). Responses hold personal data, so they are never cached."""

from __future__ import annotations

from typing import Annotated, cast

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from lending.identity.application.customer_service import MAX_LIMIT, CustomerService
from lending.identity.application.customer_views import (
    AuditLogPage,
    CustomerPage,
    CustomerView,
    FollowUpList,
    FollowUpView,
)
from lending.identity.domain.customer_search import QUERY_MAX_LENGTH
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

router = APIRouter(prefix="/v1", tags=["customers"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
Cursor = Annotated[str | None, Query(max_length=512)]
NO_STORE = {"Cache-Control": "no-store"}


def get_service(request: Request) -> CustomerService:
    return cast(CustomerService, request.app.state.customer_service)


Service = Annotated[CustomerService, Depends(get_service)]


def render(
    body: CustomerPage | CustomerView | AuditLogPage | FollowUpList | FollowUpView,
) -> JSONResponse:
    return JSONResponse(content=body.to_dict(), headers=NO_STORE)


@router.get("/customers", response_model=CustomerPage)
def list_customers(
    actor: CurrentActor,
    service: Service,
    query: Annotated[str | None, Query(max_length=QUERY_MAX_LENGTH)] = None,
    cursor: Cursor = None,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = 20,
) -> JSONResponse:
    return render(service.list_customers(actor, query=query, cursor=cursor, limit=limit))


class FollowUpRequest(BaseModel):
    outcome: str = Field(min_length=1, max_length=32)


@router.get("/customers/activation-follow-ups", response_model=FollowUpList)
def list_follow_ups(actor: CurrentActor, service: Service) -> JSONResponse:
    return render(service.follow_ups(actor))


@router.put("/customers/{customer_id}/activation-follow-up", response_model=FollowUpView)
def record_follow_up(
    customer_id: str, body: FollowUpRequest, actor: CurrentActor, service: Service
) -> JSONResponse:
    return render(service.record_follow_up(actor, customer_id, body.outcome))


@router.get("/customers/{customer_id}", response_model=CustomerView)
def get_customer(customer_id: str, actor: CurrentActor, service: Service) -> JSONResponse:
    return render(service.get_customer(actor, customer_id))


@router.get("/audit-log", response_model=AuditLogPage)
def audit_log(
    actor: CurrentActor,
    service: Service,
    account_id: Annotated[str | None, Query(max_length=64)] = None,
    cursor: Cursor = None,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = 50,
) -> JSONResponse:
    return render(service.audit_log(actor, account_id=account_id, cursor=cursor, limit=limit))
