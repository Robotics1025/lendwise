"""Public loan quotes. No authentication: a quote is a non-binding price, not an application."""

from __future__ import annotations

from typing import Annotated, Literal, cast

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field

from lending.origination.application.commands import QuoteLoan
from lending.origination.application.service import OriginationService
from lending.origination.application.views import QuoteView

router = APIRouter(prefix="/v1/loan-quotes", tags=["loan-quotes"])

# A decimal string, never a JSON number, so no float ever touches the amount (ADR 0002).
AMOUNT_PATTERN = r"^\d{1,18}(\.\d{1,4})?$"


class QuoteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    product_id: str = Field(min_length=1, max_length=64)
    product_version: int = Field(ge=1)
    amount: str = Field(pattern=AMOUNT_PATTERN)
    term: int = Field(ge=1, le=600)
    term_unit: Literal["day", "month"]


def get_service(request: Request) -> OriginationService:
    return cast(OriginationService, request.app.state.origination_service)


@router.post("", response_model=QuoteView)
def quote_loan(
    body: QuoteRequest, service: Annotated[OriginationService, Depends(get_service)]
) -> QuoteView:
    return service.quote(
        QuoteLoan(
            product_id=body.product_id,
            product_version=body.product_version,
            amount=body.amount,
            term=body.term,
            term_unit=body.term_unit,
        )
    )
