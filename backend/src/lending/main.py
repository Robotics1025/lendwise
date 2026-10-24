"""Composition root: the only module that wires adapters to application services."""

from __future__ import annotations

import json
import os
from collections.abc import Callable
from decimal import Decimal
from pathlib import Path
from typing import Any

from fastapi import FastAPI

from lending.loan_products.application.commands import (
    DraftVersion,
    FeeInput,
    PublishVersion,
    TermsInput,
)
from lending.loan_products.application.service import LoanProductService
from lending.loan_products.infrastructure.in_memory import InMemoryLoanProductStore
from lending.loan_products.presentation.http import router as loan_products_router
from lending.origination.application.ports import UnitOfWork
from lending.origination.application.service import OriginationService
from lending.origination.application.settings import OriginationSettings
from lending.origination.domain.loan_application import ProductTerms, QuoteFee
from lending.origination.domain.reason_codes import ReasonCodeCatalog
from lending.origination.infrastructure.in_memory import InMemoryOriginationStore
from lending.origination.infrastructure.postgres import (
    PostgresOriginationStore,
    create_origination_engine,
)
from lending.origination.presentation.http import me_router as my_applications_router
from lending.origination.presentation.http import router as origination_router
from lending.origination.presentation.quotes_http import router as quotes_router
from lending.origination.presentation.staff_http import router as origination_staff_router
from lending.shared.application.errors import NotFound
from lending.shared.application.ports import Clock
from lending.shared.application.security import Actor, Role
from lending.shared.domain.money import Money
from lending.shared.infrastructure.clock import SystemClock
from lending.shared.presentation.auth import Authenticator, DevHeaderAuthenticator
from lending.shared.presentation.errors import install_error_handlers
from lending.shared.presentation.me_http import router as me_router

# backend/config, next to src/; override with LENDING_CONFIG_DIR (e.g. in a container image).
DEFAULT_CONFIG_DIR = Path(__file__).resolve().parents[2] / "config"


def config_dir() -> Path:
    return Path(os.environ.get("LENDING_CONFIG_DIR", str(DEFAULT_CONFIG_DIR)))


def load_config(name: str) -> Any:
    return json.loads((config_dir() / name).read_text(encoding="utf-8"))


class PublishedTermsCatalog:
    """Origination's `ProductCatalog` port, served by the loan products published contract."""

    def __init__(self, products: LoanProductService) -> None:
        self._products = products

    def get_terms(self, product_id: str, version: int) -> ProductTerms | None:
        try:
            terms = self._products.get_terms(product_id, version)
        except NotFound:
            return None
        return ProductTerms(
            product_id=terms.product_id,
            version=terms.version,
            min_amount=Money.of(terms.min_amount, terms.currency),
            max_amount=Money.of(terms.max_amount, terms.currency),
            min_term_months=terms.min_term_months,
            max_term_months=terms.max_term_months,
            open_for_applications=terms.open_for_applications,
            monthly_interest_rate=Decimal(terms.monthly_interest_rate),
            interest_basis=terms.interest_basis,
            fees=tuple(QuoteFee(f.name, f.kind, Decimal(f.value)) for f in terms.fees),
        )


def create_app(
    *,
    origination_service: OriginationService,
    authenticator: Authenticator,
    loan_product_service: LoanProductService | None = None,
) -> FastAPI:
    if loan_product_service is None:
        loan_product_service = LoanProductService(
            uow_factory=InMemoryLoanProductStore().unit_of_work, clock=SystemClock()
        )
    app = FastAPI(title="Digital Lending System")
    app.state.origination_service = origination_service
    app.state.loan_product_service = loan_product_service
    app.state.authenticator = authenticator
    install_error_handlers(app)
    app.include_router(quotes_router)
    app.include_router(loan_products_router)
    app.include_router(origination_router)
    app.include_router(my_applications_router)
    app.include_router(origination_staff_router)
    app.include_router(me_router)

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


def seed_dev_products(products: LoanProductService, data: dict[str, Any]) -> None:
    """Draft and publish the development fixture products through the normal service.

    A separate maker and checker keep maker-checker intact even for fixtures.
    """
    maker = Actor("dev-seed-maker", frozenset({Role.PRODUCT_MANAGER}))
    checker = Actor("dev-seed-checker", frozenset({Role.PRODUCT_MANAGER, Role.PRODUCT_APPROVER}))
    for entry in data["products"]:
        raw = dict(entry["terms"])
        fees = tuple(FeeInput(**fee) for fee in raw.pop("fees", []))
        product_id = entry["product_id"]
        drafted = products.draft_version(
            maker,
            DraftVersion(
                idempotency_key=f"dev-seed-draft-{product_id}",
                product_id=product_id,
                terms=TermsInput(**raw, fees=fees),
            ),
        )
        products.publish_version(
            checker,
            PublishVersion(
                idempotency_key=f"dev-seed-publish-{product_id}",
                product_id=product_id,
                version=drafted.version,
                approval_reference=entry["approval_reference"],
            ),
        )


def create_dev_app() -> FastAPI:
    """Development app with header-based auth. Run: `uvicorn lending.main:create_dev_app --factory`.

    Stores applications in PostgreSQL when `DATABASE_URL` is set (run `alembic upgrade head`
    first), otherwise in memory, which is lost on restart. Loan products are always in memory
    and seeded from `config/dev-seed-products.json`. Refuses to start unless
    `LENDING_ENV=development`, because `DevHeaderAuthenticator` lets any caller claim any identity.
    """
    if os.environ.get("LENDING_ENV") != "development":
        raise RuntimeError("create_dev_app requires LENDING_ENV=development")

    clock: Clock = SystemClock()
    products = LoanProductService(uow_factory=InMemoryLoanProductStore().unit_of_work, clock=clock)
    # Development fixture only; NOT an approved lending policy.
    seed_dev_products(products, load_config("dev-seed-products.json"))

    database_url = os.environ.get("DATABASE_URL")
    uow_factory: Callable[[], UnitOfWork]
    if database_url:
        uow_factory = PostgresOriginationStore(create_origination_engine(database_url)).unit_of_work
    else:
        uow_factory = InMemoryOriginationStore().unit_of_work
    service = OriginationService(
        uow_factory=uow_factory,
        catalog=PublishedTermsCatalog(products),
        clock=clock,
        settings=OriginationSettings.from_dict(load_config("origination.json")),
        # DRAFT catalogue: needs client approval before real use (see the file).
        reason_codes=ReasonCodeCatalog.from_dict(load_config("reason-codes.json")),
    )
    return create_app(
        origination_service=service,
        authenticator=DevHeaderAuthenticator(),
        loan_product_service=products,
    )
