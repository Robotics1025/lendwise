"""HTTP API for loans after acceptance (docs/api/mvp-contract.md "Loans", ADR 0010).

Translates requests to service calls; holds no business rules. Repayments need an
`Idempotency-Key`.
"""

from __future__ import annotations

from typing import Annotated, cast

from fastapi import APIRouter, Depends, Header, Query, Request
from pydantic import BaseModel, ConfigDict, Field

from lending.servicing.application.service import MAX_PAGE, ServicingService
from lending.servicing.application.staff_views import (
    CollectionPage,
    LoanDetailView,
    PaymentPage,
    PortfolioView,
)
from lending.servicing.application.views import LoanView
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

me_router = APIRouter(prefix="/v1/me/loans", tags=["loans"])
staff_router = APIRouter(prefix="/v1/loans", tags=["loans"])
reports_router = APIRouter(prefix="/v1", tags=["loans"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
IdempotencyKey = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=128)]
AMOUNT = r"^\d{1,18}(\.\d{1,4})?$"
Limit = Annotated[int, Query(ge=1, le=MAX_PAGE)]
Offset = Annotated[int, Query(ge=0, le=1_000_000)]


def get_service(request: Request) -> ServicingService:
    return cast(ServicingService, request.app.state.servicing_service)


Service = Annotated[ServicingService, Depends(get_service)]


class RepaymentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    amount: str = Field(pattern=AMOUNT)
    # Optional number to collect from; the MTN/Airtel rule is a domain rule (422 + detail).
    pay_from: str | None = Field(default=None, min_length=1, max_length=32)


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
    return service.repay(actor, loan_id, body.amount, key, body.pay_from)


@staff_router.get("", response_model=list[LoanView])
def list_loans(
    actor: CurrentActor,
    service: Service,
    status: Annotated[str | None, Query(max_length=32)] = None,
    borrower_id: Annotated[str | None, Query(max_length=64)] = None,
    limit: Limit = 100,
) -> list[LoanView]:
    return service.list_loans(actor, status, limit, borrower_id)


@staff_router.get("/{loan_id}", response_model=LoanDetailView)
def loan_detail(loan_id: str, actor: CurrentActor, service: Service) -> LoanDetailView:
    return service.loan_detail(actor, loan_id)


@staff_router.post("/{loan_id}/payout", response_model=LoanView)
def release_payout(loan_id: str, actor: CurrentActor, service: Service) -> LoanView:
    return service.release_payout(actor, loan_id)


@staff_router.post("/{loan_id}/payments/{payment_id}/reconcile", response_model=LoanDetailView)
def reconcile_payment(
    loan_id: str, payment_id: str, actor: CurrentActor, service: Service
) -> LoanDetailView:
    return service.reconcile_payment(actor, loan_id, payment_id)


@reports_router.get("/payments", response_model=PaymentPage)
def list_payments(
    actor: CurrentActor,
    service: Service,
    status: Annotated[str | None, Query(max_length=32)] = None,
    kind: Annotated[str | None, Query(max_length=32)] = None,
    limit: Limit = 50,
    offset: Offset = 0,
) -> PaymentPage:
    return service.list_payments(actor, status=status, kind=kind, limit=limit, offset=offset)


@reports_router.get("/collections", response_model=CollectionPage)
def collections(
    actor: CurrentActor, service: Service, limit: Limit = 50, offset: Offset = 0
) -> CollectionPage:
    return service.collections(actor, limit=limit, offset=offset)


@reports_router.get("/portfolio", response_model=PortfolioView)
def portfolio(actor: CurrentActor, service: Service) -> PortfolioView:
    return service.portfolio(actor)
