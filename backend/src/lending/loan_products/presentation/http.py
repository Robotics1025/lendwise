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
