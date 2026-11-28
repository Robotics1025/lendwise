"""HTTP API for borrowing limits and limit policies (docs/api/mvp-contract.md, ADR 0007).

Translates requests to commands; holds no business rules. Writes need an `Idempotency-Key`.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Annotated, cast

from fastapi import APIRouter, Depends, Header, Request, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from lending.credit.application.commands import (
    AdjustLimit,
    DraftPolicy,
    LevelInput,
    PolicyTermsInput,
    PublishPolicy,
    RevisePolicy,
)
from lending.credit.application.service import CreditService
from lending.credit.application.views import BorrowingLimitView, LimitPolicyView
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

me_router = APIRouter(prefix="/v1/me", tags=["borrowing-limits"])
borrowers_router = APIRouter(prefix="/v1/borrowers", tags=["borrowing-limits"])
policies_router = APIRouter(prefix="/v1/limit-policies", tags=["limit-policies"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
IdempotencyKey = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=128)]
# Whole or decimal strings, never JSON numbers (ADR 0002); UGX has no minor unit.
AMOUNT = r"^\d{1,18}(\.\d{1,4})?$"


def get_service(request: Request) -> CreditService:
    return cast(CreditService, request.app.state.credit_service)


Service = Annotated[CreditService, Depends(get_service)]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


PERCENT = r"^\d{1,3}(\.\d{1,4})?$"


class LevelRequest(_Strict):
    level: int = Field(ge=1, le=50)
    limit: str = Field(pattern=AMOUNT)
    # Loan pricing at this level (ADR 0032), in percent.
    monthly_interest_rate: str | None = Field(default=None, pattern=PERCENT)
    fee_percent: str | None = Field(default=None, pattern=PERCENT)
    late_fee_percent: str | None = Field(default=None, pattern=PERCENT)


class PolicyTermsRequest(_Strict):
    """Contract `LimitPolicyTerms`."""

    levels: list[LevelRequest] = Field(min_length=1, max_length=50)
    start_level: int = Field(ge=1, le=50)
    default_after_days: int = Field(ge=1, le=365)
    min_amount: str | None = Field(default=None, pattern=AMOUNT)

    def to_input(self) -> PolicyTermsInput:
        return PolicyTermsInput(
            levels=tuple(
                LevelInput(
                    lv.level,
                    lv.limit,
                    lv.monthly_interest_rate,
                    lv.fee_percent,
                    lv.late_fee_percent,
                )
                for lv in self.levels
            ),
            start_level=self.start_level,
            default_after_days=self.default_after_days,
            min_amount=self.min_amount,
        )


class AdjustmentRequest(_Strict):
    limit: str = Field(pattern=AMOUNT)
    reason: str = Field(min_length=5, max_length=500)


def _limit(view: BorrowingLimitView) -> JSONResponse:
    return JSONResponse(view.to_dict())


def _policy(view: LimitPolicyView, code: int = status.HTTP_200_OK) -> JSONResponse:
    return JSONResponse(view.to_dict(), status_code=code)


@me_router.get("/borrowing-limit", response_model=BorrowingLimitView)
def my_borrowing_limit(actor: CurrentActor, service: Service) -> JSONResponse:
    return _limit(service.my_limit(actor))


class LoanFeeView(BaseModel):
    name: str
    kind: str  # "percentage" of the amount, taken from the payout
    value: str


class LoanTermsView(BaseModel):
    """What the signed-in borrower may borrow now and at what price (ADR 0032).

    Apply with `product_id = terms_id` and `product_version = version`.
    """

    terms_id: str
    version: int
    level: int
    currency: str
    min_amount: str
    max_amount: str
    term_unit: str
    allowed_terms: list[int]
    repayment_style: str
    monthly_interest_rate: str
    interest_basis: str
    fees: list[LoanFeeView]
    # Percent of a missed weekly payment, charged once when it is missed (ADR 0033).
    late_fee_percent: str
    frozen: bool


@me_router.get("/loan-terms", response_model=LoanTermsView)
def my_loan_terms(actor: CurrentActor, service: Service) -> LoanTermsView:
    facts = service.my_loan_terms(actor)
    fee = facts.fee_percent
    return LoanTermsView(
        terms_id=facts.terms_id,
        version=facts.policy_version,
        level=facts.level,
        currency=facts.currency,
        min_amount=facts.min_amount,
        max_amount=facts.max_amount,
        term_unit="day",
        allowed_terms=[7 * w for w in facts.weeks],
        repayment_style="weekly_instalments",
        monthly_interest_rate=facts.monthly_interest_rate,
        interest_basis="flat",
        fees=[]
        if Decimal(fee) == 0
        else [LoanFeeView(name="Processing fee", kind="percentage", value=fee)],
        late_fee_percent=facts.late_fee_percent,
        frozen=facts.frozen,
    )


@borrowers_router.get("/{borrower_id}/borrowing-limit", response_model=BorrowingLimitView)
def borrower_limit(borrower_id: str, actor: CurrentActor, service: Service) -> JSONResponse:
    """Staff: the limit plus `history` (newest first)."""
    return _limit(service.borrower_limit(actor, borrower_id))


@borrowers_router.post(
    "/{borrower_id}/borrowing-limit/adjustments", response_model=BorrowingLimitView
)
def adjust_limit(
    borrower_id: str,
    body: AdjustmentRequest,
    actor: CurrentActor,
    service: Service,
    idempotency_key: IdempotencyKey,
) -> JSONResponse:
    command = AdjustLimit(
        idempotency_key=idempotency_key,
        borrower_id=borrower_id,
        limit=body.limit,
        reason=body.reason,
    )
    return _limit(service.adjust_limit(actor, command))


@policies_router.get("", response_model=list[LimitPolicyView])
def list_policies(actor: CurrentActor, service: Service) -> JSONResponse:
    return JSONResponse([v.to_dict() for v in service.list_policies(actor)])


@policies_router.post("", status_code=status.HTTP_201_CREATED, response_model=LimitPolicyView)
def draft_policy(
    body: PolicyTermsRequest, actor: CurrentActor, service: Service, idempotency_key: IdempotencyKey
) -> JSONResponse:
    command = DraftPolicy(idempotency_key=idempotency_key, terms=body.to_input())
    return _policy(service.draft_policy(actor, command), status.HTTP_201_CREATED)


@policies_router.patch("/{version}", response_model=LimitPolicyView)
def revise_policy(
    version: int,
    body: PolicyTermsRequest,
    actor: CurrentActor,
    service: Service,
    idempotency_key: IdempotencyKey,
) -> JSONResponse:
    command = RevisePolicy(idempotency_key=idempotency_key, version=version, terms=body.to_input())
    return _policy(service.revise_policy(actor, command))


@policies_router.post("/{version}/publication", response_model=LimitPolicyView)
def publish_policy(
    version: int, actor: CurrentActor, service: Service, idempotency_key: IdempotencyKey
) -> JSONResponse:
    command = PublishPolicy(idempotency_key=idempotency_key, version=version)
    return _policy(service.publish_policy(actor, command))
