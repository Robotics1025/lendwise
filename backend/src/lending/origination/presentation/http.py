"""HTTP API for loan applications. Translates requests to commands; holds no business rules."""

from __future__ import annotations

from typing import Annotated, Literal, cast

from fastapi import APIRouter, Depends, Header, Request, status
from pydantic import BaseModel, ConfigDict, Field

from lending.origination.application.commands import DecideApplication, SubmitApplication
from lending.origination.application.service import OriginationService
from lending.origination.application.views import ApplicationView
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

router = APIRouter(prefix="/v1/loan-applications", tags=["loan-applications"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
IdempotencyKey = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=128)]


class SubmitApplicationRequest(BaseModel):
    """The borrower is the authenticated caller, so it is deliberately not a field here."""

    model_config = ConfigDict(extra="forbid", strict=True)

    product_id: str = Field(min_length=1, max_length=64)
    product_version: int = Field(ge=1)
    # A decimal string, never a JSON number, so no float ever touches the amount (ADR 0002).
    amount: str = Field(pattern=r"^\d{1,18}(\.\d{1,4})?$")
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    term_months: int = Field(ge=1)


class DecisionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    outcome: Literal["approve", "reject"]
    reason: str = Field(min_length=1, max_length=1000)


def get_service(request: Request) -> OriginationService:
    return cast(OriginationService, request.app.state.origination_service)


Service = Annotated[OriginationService, Depends(get_service)]


@router.post("", status_code=status.HTTP_201_CREATED, response_model=ApplicationView)
def submit_application(
    body: SubmitApplicationRequest,
    actor: CurrentActor,
    service: Service,
    idempotency_key: IdempotencyKey,
) -> ApplicationView:
    command = SubmitApplication(
        idempotency_key=idempotency_key,
        borrower_id=actor.id,
        product_id=body.product_id,
        product_version=body.product_version,
        amount=body.amount,
        currency=body.currency,
        term_months=body.term_months,
    )
    return service.submit(actor, command)


@router.get("/{application_id}", response_model=ApplicationView)
def get_application(application_id: str, actor: CurrentActor, service: Service) -> ApplicationView:
    return service.get(actor, application_id)


@router.post("/{application_id}/decision", response_model=ApplicationView)
def decide_application(
    application_id: str,
    body: DecisionRequest,
    actor: CurrentActor,
    service: Service,
    idempotency_key: IdempotencyKey,
) -> ApplicationView:
    command = DecideApplication(
        idempotency_key=idempotency_key,
        application_id=application_id,
        outcome=body.outcome,
        reason=body.reason,
    )
    return service.decide(actor, command)
