"""Composition root: the only module that wires adapters to application services."""

from __future__ import annotations

import json
import os
import sys
from collections.abc import Callable, Sequence
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from sqlalchemy import Engine

from lending.identity.application.ports import EmailSender, GoogleTokenVerifier
from lending.identity.application.service import IdentityService
from lending.identity.application.settings import IdentitySettings
from lending.identity.infrastructure.firebase import FirebaseTokenVerifier
from lending.identity.infrastructure.in_memory import InMemoryIdentityStore
from lending.identity.infrastructure.mail import (
    ConsoleEmailSender,
    InMemoryEmailSender,
    SmtpEmailSender,
    SmtpSettings,
)
from lending.identity.infrastructure.passwords import Argon2PasswordHasher
from lending.identity.infrastructure.postgres import PostgresIdentityStore
from lending.identity.presentation.http import router as identity_router
from lending.loan_products.application.commands import (
    DraftVersion,
    FeeInput,
    PublishVersion,
    TermsInput,
)
from lending.loan_products.application.service import LoanProductService
from lending.loan_products.infrastructure.in_memory import InMemoryLoanProductStore
from lending.loan_products.presentation.http import router as loan_products_router
from lending.origination.application.commands import (
    AcceptOffer,
    ApplicantInput,
    AssignApplication,
    DecideApplication,
    SubmitApplication,
)
from lending.origination.application.expire_offers import OfferExpiryJob
from lending.origination.application.ports import UnitOfWork
from lending.origination.application.service import OriginationService
from lending.origination.application.settings import OriginationSettings
from lending.origination.application.views import ApplicationView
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
from lending.shared.presentation.auth import (
    Authenticator,
    CompositeAuthenticator,
    DevHeaderAuthenticator,
    SessionAuthenticator,
)
from lending.shared.presentation.errors import install_error_handlers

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
    identity_service: IdentityService | None = None,
) -> FastAPI:
    if loan_product_service is None:
        loan_product_service = LoanProductService(
            uow_factory=InMemoryLoanProductStore().unit_of_work, clock=SystemClock()
        )
    app = FastAPI(title="Digital Lending System")
    app.state.origination_service = origination_service
    app.state.loan_product_service = loan_product_service
    app.state.authenticator = authenticator
    app.state.identity_service = identity_service or in_memory_identity_service(
        SystemClock(), InMemoryEmailSender()
    )
    install_error_handlers(app)
    app.include_router(quotes_router)
    app.include_router(loan_products_router)
    app.include_router(origination_router)
    app.include_router(my_applications_router)
    app.include_router(origination_staff_router)
    app.include_router(identity_router)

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


def database_engine() -> Engine | None:
    """The shared PostgreSQL engine when `DATABASE_URL` is set (run `alembic upgrade head`)."""
    database_url = os.environ.get("DATABASE_URL")
    return create_origination_engine(database_url) if database_url else None


def origination_uow_factory(engine: Engine | None = None) -> Callable[[], UnitOfWork]:
    """PostgreSQL when an engine is available, else memory."""
    engine = engine if engine is not None else database_engine()
    if engine is not None:
        return PostgresOriginationStore(engine).unit_of_work
    return InMemoryOriginationStore().unit_of_work


def identity_settings() -> IdentitySettings:
    return IdentitySettings(
        borrower_portal_url=os.environ.get("BORROWER_PORTAL_URL") or "http://localhost:3000",
        notice_versions=load_config("consents.json")["notices"],
    )


def in_memory_identity_service(clock: Clock, email: EmailSender) -> IdentityService:
    return IdentityService(
        uow_factory=InMemoryIdentityStore().unit_of_work,
        clock=clock,
        hasher=Argon2PasswordHasher(),
        email=email,
        settings=identity_settings(),
        google=None,
    )


def email_sender_from_env() -> EmailSender:
    """Gmail (or any) SMTP when SMTP_PASSWORD is set; otherwise log emails to the console."""
    password = os.environ.get("SMTP_PASSWORD", "")
    if not password:
        return ConsoleEmailSender()
    user = os.environ.get("SMTP_USER", "")
    return SmtpEmailSender(
        SmtpSettings(
            host=os.environ.get("SMTP_HOST") or "smtp.gmail.com",
            port=int(os.environ.get("SMTP_PORT") or "587"),
            username=user,
            password=password,
            sender=os.environ.get("SMTP_FROM") or user,
            starttls=(os.environ.get("SMTP_STARTTLS") or "true").lower() != "false",
        )
    )


def google_verifier_from_env() -> GoogleTokenVerifier | None:
    """Firebase ID-token verification when FIREBASE_PROJECT_ID is set; else Google is off (503)."""
    project_id = os.environ.get("FIREBASE_PROJECT_ID", "").strip()
    return FirebaseTokenVerifier(project_id) if project_id else None


class _ShiftedClock:
    def __init__(self, clock: Clock, offset: timedelta) -> None:
        self._clock, self._offset = clock, offset

    def now(self) -> datetime:
        return self._clock.now() + self._offset


# Obviously fake data for local demos only. Never real customer data.
_DEMO_PROFILE = ApplicantInput(
    nin="CMDEMO00000000",
    date_of_birth="1990-01-01",
    mobile_money_number="256700000000",
    income_source="salaried",
    monthly_income="1500000",
    existing_loans="0",
    purpose="Demo application",
    weekly_affordable_repayment="60000",
)


def seed_demo_applications(
    make_service: Callable[[Clock], OriginationService], clock: Clock
) -> None:
    """One application in each status, through the normal services (so events are recorded).

    Every command uses a fixed idempotency key, so seeding again after a restart replays.
    """
    borrower = Actor("demo-borrower-1", frozenset({Role.BORROWER}))
    officer = Actor("demo-officer-1", frozenset({Role.LOAN_OFFICER}))
    service = make_service(clock)

    def submit(svc: OriginationService, name: str, amount: str) -> str:
        command = SubmitApplication(
            idempotency_key=f"demo-submit-{name}",
            borrower_id=borrower.id,
            product_id="personal-loan",
            product_version=1,
            amount=amount,
            currency="UGX",
            term_months=6,
            applicant=_DEMO_PROFILE,
        )
        return svc.submit(borrower, command).id

    def decide(svc: OriginationService, name: str, app_id: str, outcome: str) -> ApplicationView:
        codes = ("A01",) if outcome == "approve" else ("R01",)
        command = DecideApplication(
            idempotency_key=f"demo-decide-{name}",
            application_id=app_id,
            outcome=outcome,
            reason_codes=codes,
            note="Demo decision",
        )
        return svc.decide(officer, command)

    submit(service, "submitted", "500000")
    in_review = submit(service, "in-review", "750000")
    service.assign(
        officer,
        AssignApplication(
            idempotency_key="demo-assign-in-review",
            application_id=in_review,
            assignee_id=officer.id,
        ),
    )
    decide(service, "approved", submit(service, "approved", "1000000"), "approve")
    accepted = decide(service, "accepted", submit(service, "accepted", "1200000"), "approve")
    if accepted.status == "approved" and accepted.offer is not None:
        service.accept_offer(
            borrower,
            AcceptOffer(
                idempotency_key="demo-accept-accepted",
                application_id=accepted.id,
                quote_total_repayable=accepted.offer.quote.total_repayable,
                confirmation_text=accepted.offer.confirmation_text_required,
            ),
        )
    decide(service, "rejected", submit(service, "rejected", "2000000"), "reject")
    # Decided ten days ago, so its offer is already past expiry when the job runs now.
    past = make_service(_ShiftedClock(clock, -timedelta(days=10)))
    decide(past, "expired", submit(past, "expired", "300000"), "approve")


def create_dev_app() -> FastAPI:
    """Development app with header-based auth. Run: `uvicorn lending.main:create_dev_app --factory`.

    Stores applications in PostgreSQL when `DATABASE_URL` is set (run `alembic upgrade head`
    first), otherwise in memory, which is lost on restart. Loan products are always in memory
    and seeded from `config/dev-seed-products.json`. `LENDING_SEED_DEMO=1` adds one demo
    application in each status. Refuses to start unless `LENDING_ENV=development`, because
    `DevHeaderAuthenticator` lets any caller claim any identity.
    """
    if os.environ.get("LENDING_ENV") != "development":
        raise RuntimeError("create_dev_app requires LENDING_ENV=development")

    clock: Clock = SystemClock()
    products = LoanProductService(uow_factory=InMemoryLoanProductStore().unit_of_work, clock=clock)
    # Development fixture only; NOT an approved lending policy.
    seed_dev_products(products, load_config("dev-seed-products.json"))

    engine = database_engine()
    uow_factory = origination_uow_factory(engine)
    identity = IdentityService(
        uow_factory=PostgresIdentityStore(engine).unit_of_work
        if engine is not None
        else InMemoryIdentityStore().unit_of_work,
        clock=clock,
        hasher=Argon2PasswordHasher(),
        email=email_sender_from_env(),
        settings=identity_settings(),
        google=google_verifier_from_env(),
    )
    # Borrowers sign in with accounts (bearer sessions). Staff keep dev headers until staff
    # accounts exist; dev headers may not claim the borrower role.
    authenticator = CompositeAuthenticator(
        SessionAuthenticator(identity),
        DevHeaderAuthenticator(allowed_roles=frozenset(Role) - {Role.BORROWER}),
    )
    settings = OriginationSettings.from_dict(load_config("origination.json"))
    # DRAFT catalogue: needs client approval before real use (see the file).
    reason_codes = ReasonCodeCatalog.from_dict(load_config("reason-codes.json"))

    def make_service(service_clock: Clock) -> OriginationService:
        return OriginationService(
            uow_factory=uow_factory,
            catalog=PublishedTermsCatalog(products),
            clock=service_clock,
            settings=settings,
            reason_codes=reason_codes,
        )

    if os.environ.get("LENDING_SEED_DEMO") == "1":
        seed_demo_applications(make_service, clock)
        OfferExpiryJob(uow_factory=uow_factory).expire_due_offers(clock.now())

    return create_app(
        origination_service=make_service(clock),
        authenticator=authenticator,
        loan_product_service=products,
        identity_service=identity,
    )


def cli(argv: Sequence[str] | None = None) -> int:
    """Operational commands. Run: `python -m lending.main expire-offers`.

    Lives in the composition root because it wires adapters (ADR 0001 allows that only here).
    """
    args = list(sys.argv[1:] if argv is None else argv)
    if args == ["expire-offers"]:
        expired = OfferExpiryJob(uow_factory=origination_uow_factory()).expire_due_offers(
            SystemClock().now()
        )
        print(f"expired {expired} offers")
        return 0
    print("usage: python -m lending.main expire-offers", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(cli())
