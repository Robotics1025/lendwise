"""Staff read endpoints: activity timeline, reason-code catalogue, origination metrics."""

from __future__ import annotations

from typing import Annotated, cast

from fastapi import APIRouter, Depends, Request

from lending.origination.application.service import OriginationService
from lending.origination.application.views import ActivityItemView, MetricsView, ReasonCodeView
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

router = APIRouter(prefix="/v1", tags=["origination-staff"])

CurrentActor = Annotated[Actor, Depends(current_actor)]


def get_service(request: Request) -> OriginationService:
    return cast(OriginationService, request.app.state.origination_service)


Service = Annotated[OriginationService, Depends(get_service)]


@router.get("/loan-applications/{application_id}/activity", response_model=list[ActivityItemView])
def application_activity(
    application_id: str, actor: CurrentActor, service: Service
) -> list[ActivityItemView]:
    return service.activity(actor, application_id)


@router.get("/reason-codes", response_model=list[ReasonCodeView])
def reason_codes(actor: CurrentActor, service: Service) -> list[ReasonCodeView]:
    return service.reason_codes(actor)


@router.get("/origination/metrics", response_model=MetricsView)
def origination_metrics(actor: CurrentActor, service: Service) -> MetricsView:
    return service.metrics(actor)
