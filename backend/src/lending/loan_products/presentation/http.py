"""HTTP API for loan products. Translates requests to commands; holds no business rules.

Reads: `GET /published` is public; listing and reading products needs a staff role.
Writes need an `Idempotency-Key`. Product managers draft and revise; publication and retirement
need a product approver who did not author the version (maker-checker, enforced in the domain).
"""

from __future__ import annotations

from typing import Annotated, Literal, cast

from fastapi import APIRouter, Depends, Header, Request, status
from pydantic import BaseModel, ConfigDict, Field

from lending.loan_products.application.commands import (
    DraftVersion,
    FeeInput,
    PublishVersion,
    RetireVersion,
    ReviseDraft,
    TermsInput,
)
from lending.loan_products.application.service import LoanProductService
from lending.loan_products.application.views import (
    ProductView,
    PublishedProductView,
    VersionView,
)
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

router = APIRouter(prefix="/v1/loan-products", tags=["loan-products"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
IdempotencyKey = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=128)]
# Decimal strings, never JSON numbers, so no float touches an amount or rate (ADR 0002).
AMOUNT = r"^\d{1,18}(\.\d{1,4})?$"
PERCENT = r"^\d{1,3}(\.\d{1,4})?$"


def get_service(request: Request) -> LoanProductService:
    return cast(LoanProductService, request.app.state.loan_product_service)


Service = Annotated[LoanProductService, Depends(get_service)]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class FeeRequest(_Strict):
    name: str = Field(min_length=1, max_length=64)
    kind: Literal["fixed", "percentage"]
    value: str = Field(pattern=AMOUNT)


class TermsRequest(_Strict):
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    min_amount: str = Field(pattern=AMOUNT)
    max_amount: str = Field(pattern=AMOUNT)
    term_unit: Literal["day", "month"]
    allowed_terms: list[Annotated[int, Field(ge=1, le=600)]] = Field(min_length=1, max_length=60)
    repayment_style: Literal["single", "weekly_instalments", "monthly_instalments"]
    monthly_interest_rate: str = Field(pattern=PERCENT)
    interest_basis: Literal["reducing", "flat"]
    fees: list[FeeRequest] = Field(default_factory=list, max_length=20)

    def to_input(self) -> TermsInput:
        return TermsInput(
            currency=self.currency,
            min_amount=self.min_amount,
            max_amount=self.max_amount,
            term_unit=self.term_unit,
            allowed_terms=tuple(self.allowed_terms),
            repayment_style=self.repayment_style,
            monthly_interest_rate=self.monthly_interest_rate,
            interest_basis=self.interest_basis,
            fees=tuple(FeeInput(name=f.name, kind=f.kind, value=f.value) for f in self.fees),
        )


class PublicationRequest(_Strict):
    approval_reference: str = Field(min_length=1, max_length=200)


class RetirementRequest(_Strict):
    reason: str = Field(min_length=1, max_length=1000)


@router.get("/published", response_model=list[PublishedProductView])
def list_published(service: Service) -> list[PublishedProductView]:
    """Public: versions currently open for applications, for the website and Apply."""
    return service.list_published()


@router.get("", response_model=list[ProductView])
def list_products(actor: CurrentActor, service: Service) -> list[ProductView]:
    return service.list_products(actor)


@router.get("/{product_id}", response_model=ProductView)
def get_product(product_id: str, actor: CurrentActor, service: Service) -> ProductView:
    return service.get_product(actor, product_id)


@router.post(
    "/{product_id}/drafts", status_code=status.HTTP_201_CREATED, response_model=VersionView
)
def draft_version(
    product_id: str,
    body: TermsRequest,
    actor: CurrentActor,
    service: Service,
    idempotency_key: IdempotencyKey,
) -> VersionView:
    command = DraftVersion(
        idempotency_key=idempotency_key, product_id=product_id, terms=body.to_input()
    )
    return service.draft_version(actor, command)


@router.patch("/{product_id}/drafts/{version}", response_model=VersionView)
def revise_draft(
    product_id: str,
    version: int,
    body: TermsRequest,
    actor: CurrentActor,
    service: Service,
    idempotency_key: IdempotencyKey,
) -> VersionView:
    command = ReviseDraft(
        idempotency_key=idempotency_key,
        product_id=product_id,
        version=version,
        terms=body.to_input(),
    )
    return service.revise_draft(actor, command)


@router.post("/{product_id}/versions/{version}/publication", response_model=VersionView)
def publish_version(
    product_id: str,
    version: int,
    body: PublicationRequest,
    actor: CurrentActor,
    service: Service,
    idempotency_key: IdempotencyKey,
) -> VersionView:
    command = PublishVersion(
        idempotency_key=idempotency_key,
        product_id=product_id,
        version=version,
        approval_reference=body.approval_reference,
    )
    return service.publish_version(actor, command)


@router.post("/{product_id}/versions/{version}/retirement", response_model=VersionView)
def retire_version(
    product_id: str,
    version: int,
    body: RetirementRequest,
    actor: CurrentActor,
    service: Service,
    idempotency_key: IdempotencyKey,
) -> VersionView:
    command = RetireVersion(
        idempotency_key=idempotency_key, product_id=product_id, version=version, reason=body.reason
    )
    return service.retire_version(actor, command)
