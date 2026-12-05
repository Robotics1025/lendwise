"""HTTP API for notifications (docs/api/mvp-contract.md "Notifications", ADR 0012).

Translates requests to service calls; holds no business rules. Borrower routes need a borrower
session and only ever touch the caller's own notifications, devices and preferences.
"""

from __future__ import annotations

from typing import Annotated, Literal, cast

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from lending.notifications.application.service import NotificationService
from lending.notifications.application.views import (
    DeliveryLogView,
    NotificationListView,
    PreferencesView,
    StaffSendView,
)
from lending.notifications.domain.notification import Preferences
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

me_router = APIRouter(prefix="/v1/me", tags=["notifications"])
staff_router = APIRouter(prefix="/v1/notifications", tags=["notifications"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
Cursor = Annotated[str | None, Query(max_length=32)]


def get_service(request: Request) -> NotificationService:
    return cast(NotificationService, request.app.state.notification_service)


Service = Annotated[NotificationService, Depends(get_service)]


class DeviceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    token: str = Field(min_length=1, max_length=4096)
    platform: Literal["android", "ios", "web"]


class PreferencesRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    push: bool
    sms: bool
    email: bool
    # Accepted from older apps and ignored: marketing changes only via POST /v1/me/marketing,
    # which also records the consent (ADR 0022).
    marketing: bool | None = None


@me_router.get("/notifications", response_model=NotificationListView)
def my_notifications(
    actor: CurrentActor,
    service: Service,
    cursor: Cursor = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> NotificationListView:
    return service.my_notifications(actor, cursor, limit)


@me_router.post("/notifications/read-all", status_code=204)
def read_all(actor: CurrentActor, service: Service) -> Response:
    service.mark_all_read(actor)
    return Response(status_code=204)


@me_router.post("/notifications/{notification_id}/read", status_code=204)
def read_one(notification_id: str, actor: CurrentActor, service: Service) -> Response:
    service.mark_read(actor, notification_id)
    return Response(status_code=204)


@me_router.post("/devices", status_code=204)
def register_device(body: DeviceRequest, actor: CurrentActor, service: Service) -> Response:
    service.register_device(actor, body.token, body.platform)
    return Response(status_code=204)


@me_router.delete("/devices/{token}", status_code=204)
def remove_device(token: str, actor: CurrentActor, service: Service) -> Response:
    service.remove_device(actor, token)
    return Response(status_code=204)


@me_router.get("/notification-preferences", response_model=PreferencesView)
def get_preferences(actor: CurrentActor, service: Service) -> PreferencesView:
    return service.preferences(actor)


@me_router.put("/notification-preferences", response_model=PreferencesView)
def put_preferences(
    body: PreferencesRequest, actor: CurrentActor, service: Service
) -> PreferencesView:
    return service.set_preferences(
        actor,
        Preferences(push=body.push, sms=body.sms, email=body.email, marketing=False),
    )


@staff_router.get("/log", response_model=DeliveryLogView)
def delivery_log(
    actor: CurrentActor,
    service: Service,
    borrower_id: Annotated[str | None, Query(max_length=64)] = None,
    cursor: Cursor = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    kind: Annotated[str | None, Query(max_length=32)] = None,
) -> DeliveryLogView:
    return service.delivery_log(actor, borrower_id, cursor, limit, kind)


class StaffMessageRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    borrower_ids: list[Annotated[str, Field(min_length=1, max_length=64)]] = Field(
        min_length=1, max_length=500
    )
    channel: Literal["sms", "push"]
    title: str = Field(default="", max_length=200)
    text: str = Field(min_length=1, max_length=2000)
    purpose: Literal["service", "promotion"] = "service"


@staff_router.post("/messages", response_model=StaffSendView, status_code=201)
def send_message(
    body: StaffMessageRequest,
    actor: CurrentActor,
    service: Service,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=128)],
) -> StaffSendView:
    return service.send_staff_message(
        actor,
        body.borrower_ids,
        body.channel,
        body.title,
        body.text,
        idempotency_key,
        promotion=body.purpose == "promotion",
    )
