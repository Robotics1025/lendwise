"""HTTP API for loans after acceptance (docs/api/mvp-contract.md "Loans", ADR 0010).

Translates requests to service calls; holds no business rules. Repayments need an
`Idempotency-Key`.
"""

from __future__ import annotations

from typing import Annotated, cast

from fastapi import APIRouter, Depends, Header, Query, Request
from pydantic import BaseModel, ConfigDict, Field

from lending.servicing.application.service import ServicingService
from lending.servicing.application.views import LoanView
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

me_router = APIRouter(prefix="/v1/me/loans", tags=["loans"])
staff_router = APIRouter(prefix="/v1/loans", tags=["loans"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
IdempotencyKey = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=128)]
AMOUNT = r"^\d{1,18}(\.\d{1,4})?$"


def get_service(request: Request) -> ServicingService:
    return cast(ServicingService, request.app.state.servicing_service)


Service = Annotated[ServicingService, Depends(get_service)]


class RepaymentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    amount: str = Field(pattern=AMOUNT)


@me_router.get("", response_model=list[LoanView])
def my_loans(actor: CurrentActor, service: Service) -> list[LoanView]:
    return service.my_loans(actor)


@me_router.get("/{loan_id}", response_model=LoanView)
def my_loan(loan_id: str, actor: CurrentActor, service: Service) -> LoanView:
    return service.my_loan(actor, loan_id)


@me_router.post("/{loan_id}/repayments", response_model=LoanView)
def repay(
    loan_id: str,
    body: RepaymentRequest,
    key: IdempotencyKey,
    actor: CurrentActor,
    service: Service,
) -> LoanView:
    return service.repay(actor, loan_id, body.amount, key)


@staff_router.get("", response_model=list[LoanView])
def list_loans(
    actor: CurrentActor,
    service: Service,
    status: Annotated[str | None, Query(max_length=32)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> list[LoanView]:
    return service.list_loans(actor, status, limit)


@staff_router.post("/{loan_id}/payout", response_model=LoanView)
def release_payout(loan_id: str, actor: CurrentActor, service: Service) -> LoanView:
    return service.release_payout(actor, loan_id)
