"""HTTP API for loan products. Translates requests to commands; holds no business rules."""

from __future__ import annotations

from typing import Annotated, cast

from fastapi import APIRouter, Depends, Request

from lending.loan_products.application.service import LoanProductService
from lending.loan_products.application.views import PublishedProductView

router = APIRouter(prefix="/v1/loan-products", tags=["loan-products"])


def get_service(request: Request) -> LoanProductService:
    return cast(LoanProductService, request.app.state.loan_product_service)


Service = Annotated[LoanProductService, Depends(get_service)]


@router.get("/published", response_model=list[PublishedProductView])
def list_published(service: Service) -> list[PublishedProductView]:
    """Public: versions currently open for applications, for the website and Apply."""
    return service.list_published()


from fastapi import Header
from pydantic import BaseModel, ConfigDict, Field
from lending.loan_products.application.commands import DraftVersion, ReviseDraft, PublishVersion, RetireVersion, TermsInput, FeeInput
from lending.loan_products.application.views import ProductView, VersionView
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

CurrentActor = Annotated[Actor, Depends(current_actor)]
IdempotencyKey = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=128)]

class FeeRequest(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    name: str
    kind: str
    value: str

class TermsRequest(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    currency: str
    min_amount: str
    max_amount: str
    min_term_months: int
    max_term_months: int
    monthly_interest_rate: str
    interest_basis: str
    fees: list[FeeRequest] = Field(default_factory=list)
    repayment_frequency: str = "monthly"

    def command_terms(self) -> TermsInput:
        return TermsInput(**self.model_dump(exclude={"fees"}), fees=tuple(FeeInput(**f.model_dump()) for f in self.fees))

class PublicationRequest(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    approval_reference: str

class RetirementRequest(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    reason: str

@router.get("")
def list_products(actor: CurrentActor, service: Service) -> list[ProductView]:
    return service.list_products(actor)

@router.get("/{product_id}")
def get_product(product_id: str, actor: CurrentActor, service: Service) -> ProductView:
    return service.get_product(actor, product_id)

@router.post("/{product_id}/drafts", status_code=201)
def draft(product_id: str, body: TermsRequest, actor: CurrentActor, service: Service, idempotency_key: IdempotencyKey) -> VersionView:
    return service.draft_version(actor, DraftVersion(idempotency_key, product_id, body.command_terms()))

@router.patch("/{product_id}/drafts/{version}")
def revise(product_id: str, version: int, body: TermsRequest, actor: CurrentActor, service: Service, idempotency_key: IdempotencyKey) -> VersionView:
    return service.revise_draft(actor, ReviseDraft(idempotency_key, product_id, version, body.command_terms()))

@router.post("/{product_id}/versions/{version}/publication")
def publish(product_id: str, version: int, body: PublicationRequest, actor: CurrentActor, service: Service, idempotency_key: IdempotencyKey) -> VersionView:
    return service.publish_version(actor, PublishVersion(idempotency_key, product_id, version, body.approval_reference))

@router.post("/{product_id}/versions/{version}/retirement")
def retire(product_id: str, version: int, body: RetirementRequest, actor: CurrentActor, service: Service, idempotency_key: IdempotencyKey) -> VersionView:
    return service.retire_version(actor, RetireVersion(idempotency_key, product_id, version, body.reason))
