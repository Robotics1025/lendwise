"""HTTP API for data-rights requests (docs/api/mvp-contract.md "Data-rights requests").

Translates requests to service calls; holds no business rules. `Idempotency-Key` is optional
on submit (the one-open-request-per-kind rule already stops duplicates) and required on a
staff decision.
"""

from __future__ import annotations

from typing import Annotated, Literal, cast

from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi import status as http_status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from lending.privacy.application.service import DataRightsService
from lending.privacy.application.views import DataRequestView, StaffDataRequestView
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

me_router = APIRouter(prefix="/v1/me/data-requests", tags=["data-rights"])
staff_router = APIRouter(prefix="/v1/data-requests", tags=["data-rights"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
IdempotencyKey = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=128)]
OptionalIdempotencyKey = Annotated[
    str | None, Header(alias="Idempotency-Key", min_length=8, max_length=128)
]
NO_STORE = {"Cache-Control": "no-store"}


def get_service(request: Request) -> DataRightsService:
    return cast(DataRightsService, request.app.state.data_rights_service)


Service = Annotated[DataRightsService, Depends(get_service)]


class DataRequestBody(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    kind: Literal["access", "deletion", "correction", "withdraw_consent"]
    details: str | None = Field(default=None, max_length=1000)


class DecisionBody(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    outcome: Literal["completed", "refused"]
    note: str = Field(min_length=1, max_length=1000)


def _render(body: object, code: int = 200) -> JSONResponse:
    if isinstance(body, list):
        content: object = [item.to_dict() for item in body]
    else:
        content = cast(DataRequestView | StaffDataRequestView, body).to_dict()
    return JSONResponse(status_code=code, content=content, headers=NO_STORE)


@me_router.post("", status_code=http_status.HTTP_201_CREATED, response_model=DataRequestView)
def submit(
    body: DataRequestBody,
    actor: CurrentActor,
    service: Service,
    key: OptionalIdempotencyKey = None,
) -> JSONResponse:
    view = service.submit(actor, body.kind, body.details, key)
    return _render(view, http_status.HTTP_201_CREATED)


@me_router.get("", response_model=list[DataRequestView])
def my_requests(actor: CurrentActor, service: Service) -> JSONResponse:
    return _render(service.my_requests(actor))


@staff_router.get("", response_model=list[StaffDataRequestView])
def list_requests(
    actor: CurrentActor,
    service: Service,
    status: Annotated[str | None, Query(max_length=32)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> JSONResponse:
    return _render(service.list_requests(actor, status, limit))


@staff_router.post("/{request_id}/decision", response_model=StaffDataRequestView)
def decide(
    request_id: str, body: DecisionBody, actor: CurrentActor, service: Service, key: IdempotencyKey
) -> JSONResponse:
    return _render(service.decide(actor, request_id, body.outcome, body.note, key))
