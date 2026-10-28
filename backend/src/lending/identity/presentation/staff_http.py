"""HTTP API for staff accounts (docs/api/mvp-contract.md "Staff accounts and admin sign-in")."""

from __future__ import annotations

from typing import Annotated, Literal, cast

from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi import status as http_status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from lending.identity.application.staff_service import MAX_LIMIT, CreateStaff, StaffService
from lending.identity.application.staff_views import StaffMemberView, StaffPage
from lending.identity.application.views import SessionView
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

router = APIRouter(prefix="/v1", tags=["staff"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
IdempotencyKey = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=128)]
StaffRole = Literal[
    "loan_officer",
    "credit_manager",
    "product_manager",
    "product_approver",
    "operations",
    "auditor",
    "admin",
]
NO_STORE = {"Cache-Control": "no-store"}


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class CreateStaffRequest(_Strict):
    email: str = Field(min_length=1, max_length=320)
    full_name: str = Field(max_length=200)
    roles: list[StaffRole] = Field(min_length=1, max_length=7)


class UpdateStaffRequest(_Strict):
    roles: list[StaffRole] | None = Field(default=None, min_length=1, max_length=7)
    active: bool | None = None


class SetPasswordRequest(_Strict):
    token: str = Field(min_length=1, max_length=512)
    password: str = Field(min_length=1, max_length=1024)


def get_service(request: Request) -> StaffService:
    return cast(StaffService, request.app.state.staff_service)


Service = Annotated[StaffService, Depends(get_service)]


def render(body: StaffMemberView | StaffPage, code: int = 200) -> JSONResponse:
    return JSONResponse(status_code=code, content=body.to_dict(), headers=NO_STORE)


@router.post("/staff", status_code=http_status.HTTP_201_CREATED, response_model=StaffMemberView)
def create_staff(
    body: CreateStaffRequest, actor: CurrentActor, service: Service, idempotency_key: IdempotencyKey
) -> JSONResponse:
    command = CreateStaff(
        idempotency_key=idempotency_key,
        email=body.email,
        full_name=body.full_name,
        roles=tuple(body.roles),
    )
    return render(service.create(actor, command), http_status.HTTP_201_CREATED)


@router.get("/staff", response_model=StaffPage)
def list_staff(
    actor: CurrentActor,
    service: Service,
    cursor: Annotated[str | None, Query(max_length=512)] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = 20,
) -> JSONResponse:
    return render(service.list_staff(actor, cursor=cursor, limit=limit))


@router.patch("/staff/{staff_id}", response_model=StaffMemberView)
def update_staff(
    staff_id: str, body: UpdateStaffRequest, actor: CurrentActor, service: Service
) -> JSONResponse:
    return render(service.update(actor, staff_id, roles=body.roles, active=body.active))


@router.post("/auth/set-password", response_model=SessionView)
def set_password(body: SetPasswordRequest, service: Service) -> SessionView:
    return service.set_password(body.token, body.password)
