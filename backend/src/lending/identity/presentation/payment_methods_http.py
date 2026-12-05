"""HTTP API for a borrower's payment methods (docs/api/mvp-contract.md "Payment methods",
ADR 0015). Translates requests to service calls; holds no business rules."""

from __future__ import annotations

from typing import Annotated, Literal, cast

from fastapi import APIRouter, Depends, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field

from lending.identity.application.payment_methods import PaymentMethodService, PaymentMethodView
from lending.identity.application.service import IdentityService
from lending.identity.domain.payment_methods import LABEL_MAX_LENGTH
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

router = APIRouter(prefix="/v1/me/payment-methods", tags=["payment methods"])

CurrentActor = Annotated[Actor, Depends(current_actor)]


def get_service(request: Request) -> PaymentMethodService:
    return cast(IdentityService, request.app.state.identity_service).payment_methods


Service = Annotated[PaymentMethodService, Depends(get_service)]


class NewPaymentMethod(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    kind: Literal["mobile_money"]
    # Bound here only caps input size; the number rule is a domain rule (422 + detail).
    msisdn: str = Field(min_length=1, max_length=32)
    label: str | None = Field(default=None, max_length=LABEL_MAX_LENGTH)


@router.get("", response_model=list[PaymentMethodView])
def my_payment_methods(actor: CurrentActor, service: Service) -> list[PaymentMethodView]:
    return service.my_payment_methods(actor)


@router.post("", response_model=PaymentMethodView, status_code=status.HTTP_201_CREATED)
def add_payment_method(
    body: NewPaymentMethod, actor: CurrentActor, service: Service
) -> PaymentMethodView:
    return service.add(actor, msisdn=body.msisdn, label=body.label)


@router.delete("/{method_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_payment_method(method_id: str, actor: CurrentActor, service: Service) -> Response:
    service.remove(actor, method_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
