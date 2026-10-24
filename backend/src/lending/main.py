"""Composition root: the only module that wires adapters to application services."""

from __future__ import annotations

import os

from fastapi import FastAPI

from lending.origination.application.service import OriginationService
from lending.origination.domain.loan_application import ProductTerms
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
)
from lending.origination.presentation.http import router as origination_router
from lending.shared.domain.money import Money
from lending.shared.infrastructure.clock import SystemClock
from lending.shared.presentation.auth import Authenticator, DevHeaderAuthenticator
from lending.shared.presentation.errors import install_error_handlers


def create_app(*, origination_service: OriginationService, authenticator: Authenticator) -> FastAPI:
    app = FastAPI(title="Digital Lending System")
    app.state.origination_service = origination_service
    app.state.authenticator = authenticator
    install_error_handlers(app)
    app.include_router(origination_router)

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


def create_dev_app() -> FastAPI:
    """In-memory app with header-based auth. Run: `uvicorn lending.main:create_dev_app --factory`.

    Refuses to start unless `LENDING_ENV=development`, because `DevHeaderAuthenticator` lets any
    caller claim any identity and data is lost on restart.
    """
    if os.environ.get("LENDING_ENV") != "development":
        raise RuntimeError("create_dev_app requires LENDING_ENV=development")

    # Development fixture only; NOT an approved lending policy.
    personal_loan_v1 = ProductTerms(
        product_id="personal-loan",
        version=1,
        min_amount=Money.of("100000", "UGX"),
        max_amount=Money.of("5000000", "UGX"),
        min_term_months=1,
        max_term_months=12,
        open_for_applications=True,
    )
    store = InMemoryOriginationStore()
    service = OriginationService(
        uow_factory=store.unit_of_work,
        catalog=InMemoryProductCatalog([personal_loan_v1]),
        clock=SystemClock(),
    )
    return create_app(origination_service=service, authenticator=DevHeaderAuthenticator())
