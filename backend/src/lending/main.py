"""Composition root: the only module that wires adapters to application services."""

from __future__ import annotations

import os
from collections.abc import Callable

from fastapi import FastAPI

from lending.origination.application.ports import UnitOfWork
from lending.origination.application.service import OriginationService
from lending.origination.domain.loan_application import ProductTerms
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
)
from lending.origination.infrastructure.postgres import (
    PostgresOriginationStore,
    create_origination_engine,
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
    """Development app with header-based auth. Run: `uvicorn lending.main:create_dev_app --factory`.

    Stores data in PostgreSQL when `DATABASE_URL` is set (run `alembic upgrade head` first),
    otherwise in memory, which is lost on restart. Refuses to start unless
    `LENDING_ENV=development`, because `DevHeaderAuthenticator` lets any caller claim any identity.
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
    database_url = os.environ.get("DATABASE_URL")
    uow_factory: Callable[[], UnitOfWork]
    if database_url:
        uow_factory = PostgresOriginationStore(create_origination_engine(database_url)).unit_of_work
    else:
        uow_factory = InMemoryOriginationStore().unit_of_work
    service = OriginationService(
        uow_factory=uow_factory,
        catalog=InMemoryProductCatalog([personal_loan_v1]),
        clock=SystemClock(),
    )
    return create_app(origination_service=service, authenticator=DevHeaderAuthenticator())
