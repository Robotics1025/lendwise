"""HTTP API for loans after acceptance (docs/api/mvp-contract.md "Loans", ADR 0010).

Translates requests to service calls; holds no business rules. Repayments need an
`Idempotency-Key`.
"""

from __future__ import annotations

from datetime import date
from html import escape
from typing import Annotated, Literal, cast

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, ConfigDict, Field

from lending.servicing.application.follow_ups import (
    FollowUpService,
    FollowUpSummary,
    LoanFollowUpView,
    RecordFollowUp,
)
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
# Public: the card provider sends the borrower's browser here after the hosted checkout.
card_return_router = APIRouter(prefix="/v1/payments/card", tags=["loans"])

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
    # "card" pays on the provider's hosted checkout (ADR 0017); `pay_from` is mobile money only.
    method: Literal["mobile_money", "card"] = "mobile_money"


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
    return service.repay(actor, loan_id, body.amount, key, body.pay_from, body.method)


PAID = "Payment received. You can return to the LendWise app."
NOT_PAID = "Payment not completed. Return to the app to try again."


def small_page(title: str, body: str, status_code: int = 200) -> HTMLResponse:
    """A tiny self-contained HTML page: no scripts, nothing loaded from elsewhere."""
    html = (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f"<title>{escape(title)}</title><style>body{{font-family:system-ui,sans-serif;"
        "margin:0;padding:48px 16px;text-align:center;background:#fff;color:#111}"
        "@media (prefers-color-scheme:dark){body{background:#111;color:#eee}}"
        "p{font-size:18px;max-width:28rem;margin:0 auto 16px}"
        "button{font-size:16px;padding:12px 20px;margin:6px;border-radius:8px}</style>"
        f"</head><body>{body}</body></html>"
    )
    return HTMLResponse(
        html,
        status_code=status_code,
        headers={
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": (
                "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'"
            ),
        },
    )


@card_return_router.get("/return", response_class=HTMLResponse)
def card_return(
    service: Service,
    tx_ref: Annotated[str, Query(max_length=64)] = "",
    status: Annotated[str | None, Query(max_length=32)] = None,
) -> HTMLResponse:
    """Where the hosted checkout sends the borrower back. Asks the provider at once.

    The `status` in the link is ignored: anyone can type it. The app polls the loan and does
    not depend on this page.
    """
    paid = service.card_returned(tx_ref)
    return small_page("LendWise payment", f"<p>{escape(PAID if paid else NOT_PAID)}</p>")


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


# Release and reconcile accept an `Idempotency-Key` but do not require one: their state
# guards make a repeat harmless (a release needs a held or failed payout; reconciling only
# asks the provider about open payments and never sends money blindly). See the API contract.
OptionalIdempotencyKey = Annotated[
    str | None, Header(alias="Idempotency-Key", min_length=8, max_length=128)
]


@staff_router.post("/{loan_id}/payout", response_model=LoanView)
def release_payout(
    loan_id: str, actor: CurrentActor, service: Service, key: OptionalIdempotencyKey = None
) -> LoanView:
    return service.release_payout(actor, loan_id)


@staff_router.post("/{loan_id}/payments/{payment_id}/reconcile", response_model=LoanDetailView)
def reconcile_payment(
    loan_id: str,
    payment_id: str,
    actor: CurrentActor,
    service: Service,
    key: OptionalIdempotencyKey = None,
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


# Collections follow-up (ADR 0031): notes, promises to pay and who is chasing each late loan.


def get_follow_ups(request: Request) -> FollowUpService:
    service = getattr(request.app.state, "follow_up_service", None)
    if service is None:
        raise HTTPException(status_code=404, detail="follow-ups are not enabled")
    return cast(FollowUpService, service)


FollowUps = Annotated[FollowUpService, Depends(get_follow_ups)]


class FollowUpRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    channel: str = Field(max_length=16)
    outcome: str | None = Field(default=None, max_length=32)
    reason: str | None = Field(default=None, max_length=32)
    note: str = Field(default="", max_length=1000)
    promise_amount: str | None = Field(default=None, max_length=24)
    promise_by: date | None = None


class AssignRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # None takes the loan off whoever had it.
    staff_id: str | None = Field(default=None, max_length=128)
    staff_name: str | None = Field(default=None, max_length=200)


@staff_router.get("/{loan_id}/follow-ups", response_model=LoanFollowUpView)
def follow_ups(loan_id: str, actor: CurrentActor, service: FollowUps) -> LoanFollowUpView:
    return service.for_loan(actor, loan_id)


@staff_router.post("/{loan_id}/follow-ups", response_model=LoanFollowUpView, status_code=201)
def record_follow_up(
    loan_id: str, body: FollowUpRequest, actor: CurrentActor, service: FollowUps
) -> LoanFollowUpView:
    return service.record(
        actor,
        loan_id,
        RecordFollowUp(
            channel=body.channel,
            outcome=body.outcome,
            reason=body.reason,
            note=body.note,
            promise_amount=body.promise_amount,
            promise_by=body.promise_by,
        ),
    )


@staff_router.put("/{loan_id}/assignee", response_model=LoanFollowUpView)
def assign(
    loan_id: str, body: AssignRequest, actor: CurrentActor, service: FollowUps
) -> LoanFollowUpView:
    return service.assign(actor, loan_id, body.staff_id, body.staff_name)


@reports_router.get("/follow-ups", response_model=list[FollowUpSummary])
def follow_up_summaries(
    actor: CurrentActor,
    service: FollowUps,
    loan_id: Annotated[list[str], Query()],
) -> list[FollowUpSummary]:
    return service.summaries(actor, loan_id)
