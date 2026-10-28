"""Composition root: the only module that wires adapters to application services."""

from __future__ import annotations

import argparse
import io
import json
import logging
import os
import sys
from collections.abc import Callable, Sequence
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any
from uuid import UUID

from cryptography.fernet import Fernet
from fastapi import FastAPI
from PIL import Image
from sqlalchemy import Engine

from lending.credit.application.commands import (
    AdjustLimit,
    DraftPolicy,
    LevelInput,
    PolicyTermsInput,
    PublishPolicy,
)
from lending.credit.application.ports import UnitOfWork as CreditUnitOfWork
from lending.credit.application.service import CreditService
from lending.credit.infrastructure.in_memory import InMemoryCreditStore
from lending.credit.infrastructure.postgres import PostgresCreditStore
from lending.credit.presentation.http import borrowers_router as borrower_limits_router
from lending.credit.presentation.http import me_router as my_limit_router
from lending.credit.presentation.http import policies_router as limit_policies_router
from lending.identity.application.ports import DocumentStore, EmailSender, GoogleTokenVerifier
from lending.identity.application.ports import UnitOfWork as IdentityUnitOfWork
from lending.identity.application.service import IdentityService
from lending.identity.application.settings import IdentitySettings, KycSettings, StaffSettings
from lending.identity.application.staff_service import StaffService
from lending.identity.application.verification_service import (
    DecideIdentity,
    IdentityVerificationService,
)
from lending.identity.domain.account import Account
from lending.identity.domain.review_codes import ReviewCodeCatalog
from lending.identity.infrastructure.documents import (
    EncryptedDocumentStore,
    FilesystemDocumentStore,
    InMemoryDocumentStore,
    generate_key,
)
from lending.identity.infrastructure.firebase import FirebaseTokenVerifier
from lending.identity.infrastructure.images import PillowImageSanitizer
from lending.identity.infrastructure.in_memory import InMemoryIdentityStore
from lending.identity.infrastructure.mail import (
    ConsoleEmailSender,
    InMemoryEmailSender,
    SmtpEmailSender,
    SmtpSettings,
)
from lending.identity.infrastructure.passwords import Argon2PasswordHasher
from lending.identity.infrastructure.postgres import PostgresIdentityStore
from lending.identity.infrastructure.verifiers import ManualReviewVerifier
from lending.identity.presentation.http import router as identity_router
from lending.identity.presentation.staff_http import router as staff_router
from lending.identity.presentation.verification_http import me_router as my_identity_router
from lending.identity.presentation.verification_http import (
    staff_router as identity_reviews_router,
)
from lending.loan_products.application.commands import (
    DraftVersion,
    FeeInput,
    PublishVersion,
    TermsInput,
)
from lending.loan_products.application.errors import DEFAULT_INTEREST_CAP_MONTHLY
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
from lending.origination.application.ports import BorrowerIdentity, BorrowerLimit, UnitOfWork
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
from lending.shared.application.errors import ApplicationError, NotFound
from lending.shared.application.ports import Clock
from lending.shared.application.security import Actor, Role
from lending.shared.domain.model import DomainError
from lending.shared.domain.money import Money
from lending.shared.infrastructure.clock import SystemClock
from lending.shared.presentation.auth import (
    Authenticator,
    CompositeAuthenticator,
    DevHeaderAuthenticator,
    SessionAuthenticator,
)
from lending.shared.presentation.errors import install_error_handlers

logger = logging.getLogger(__name__)

# backend/config, next to src/; override with LENDING_CONFIG_DIR (e.g. in a container image).
DEFAULT_CONFIG_DIR = Path(__file__).resolve().parents[2] / "config"
# Encrypted ID images in development; override with KYC_STORAGE_DIR. Gitignored.
DEFAULT_KYC_STORAGE_DIR = Path(__file__).resolve().parents[2] / ".kyc-store"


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
            term_unit=terms.term_unit,
            allowed_terms=terms.allowed_terms,
            repayment_style=terms.repayment_style,
            open_for_applications=terms.open_for_applications,
            monthly_interest_rate=Decimal(terms.monthly_interest_rate),
            interest_basis=terms.interest_basis,
            fees=tuple(QuoteFee(f.name, f.kind, Decimal(f.value)) for f in terms.fees),
        )


class AccountIdentityDirectory:
    """Origination's `BorrowerIdentities` port, served by the identity context's contract."""

    def __init__(self, verification: IdentityVerificationService) -> None:
        self._verification = verification

    def get(self, borrower_id: str) -> BorrowerIdentity | None:
        facts = self._verification.borrower_identity(borrower_id)
        if facts is None:
            return None
        return BorrowerIdentity(
            status=facts.status,
            nin=facts.nin,
            date_of_birth=facts.date_of_birth,
            mobile_money_number=facts.mobile_money_number,
        )


class CreditLimitDirectory:
    """Origination's `BorrowingLimits` port, served by the credit context's contract."""

    def __init__(self, credit: CreditService) -> None:
        self._credit = credit

    def get(self, borrower_id: str) -> BorrowerLimit | None:
        facts = self._credit.limit_facts(borrower_id)
        if facts is None:
            return None
        return BorrowerLimit(limit=Money.of(facts.limit, facts.currency), frozen=facts.frozen)


class PublishedProductCeiling:
    """Credit's `ProductCeiling` port: the highest maximum of the products open for applications."""

    def __init__(self, products: LoanProductService) -> None:
        self._products = products

    def highest_maximum(self) -> Money | None:
        maxima = [
            Money.of(p.max_amount, p.currency)
            for p in self._products.list_published()
            if p.currency == "UGX"
        ]
        return max(maxima, key=lambda m: m.amount) if maxima else None


class AccountBorrowerDirectory:
    """Credit's `BorrowerDirectory` port: any existing account id (identity context)."""

    def __init__(self, verification: IdentityVerificationService) -> None:
        self._verification = verification

    def is_borrower(self, borrower_id: str) -> bool:
        return self._verification.borrower_identity(borrower_id) is not None


def credit_service(
    uow_factory: Callable[[], CreditUnitOfWork],
    clock: Clock,
    products: LoanProductService,
    verification: IdentityVerificationService,
) -> CreditService:
    return CreditService(
        uow_factory=uow_factory,
        clock=clock,
        ceiling=PublishedProductCeiling(products),
        borrowers=AccountBorrowerDirectory(verification),
    )


def create_app(
    *,
    origination_service: OriginationService,
    authenticator: Authenticator,
    loan_product_service: LoanProductService | None = None,
    identity_service: IdentityService | None = None,
    identity_verification_service: IdentityVerificationService | None = None,
    staff_service: StaffService | None = None,
    credit_service: CreditService | None = None,
) -> FastAPI:
    """Wire the HTTP app. Identity and its verification must share one store, so pass both
    or neither (neither: in-memory, with an ephemeral encryption key; tests only).

    Staff administration also shares that store: it is built alongside the in-memory identity
    services, and otherwise mounted only when `staff_service` is passed.
    """
    if loan_product_service is None:
        loan_product_service = LoanProductService(
            uow_factory=InMemoryLoanProductStore().unit_of_work, clock=SystemClock()
        )
    if (identity_service is None) != (identity_verification_service is None):
        raise ValueError("pass identity_service and identity_verification_service together")
    if identity_service is None or identity_verification_service is None:
        if staff_service is not None:
            raise ValueError("staff_service needs the identity services it shares a store with")
        identity_service, identity_verification_service, staff_service = (
            in_memory_identity_services(SystemClock(), InMemoryEmailSender())
        )
    if credit_service is None:
        # No policy is published in this default store, so limit reads answer 503 until one is.
        credit_service = CreditService(
            uow_factory=InMemoryCreditStore().unit_of_work,
            clock=SystemClock(),
            ceiling=PublishedProductCeiling(loan_product_service),
            borrowers=AccountBorrowerDirectory(identity_verification_service),
        )
    app = FastAPI(title="Digital Lending System")
    app.state.credit_service = credit_service
    app.state.origination_service = origination_service
    app.state.loan_product_service = loan_product_service
    app.state.authenticator = authenticator
    app.state.identity_service = identity_service
    app.state.identity_verification_service = identity_verification_service
    app.state.staff_service = staff_service
    install_error_handlers(app)
    app.include_router(quotes_router)
    app.include_router(loan_products_router)
    app.include_router(origination_router)
    app.include_router(my_applications_router)
    app.include_router(origination_staff_router)
    app.include_router(identity_router)
    app.include_router(my_identity_router)
    app.include_router(identity_reviews_router)
    app.include_router(my_limit_router)
    app.include_router(borrower_limits_router)
    app.include_router(limit_policies_router)
    if staff_service is not None:
        app.include_router(staff_router)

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
        raw["allowed_terms"] = tuple(raw["allowed_terms"])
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


def interest_cap_monthly() -> Decimal:
    """`INTEREST_CAP_MONTHLY`: highest publishable monthly rate in percent (default 2.8)."""
    raw = os.environ.get("INTEREST_CAP_MONTHLY", "").strip()
    if not raw:
        return DEFAULT_INTEREST_CAP_MONTHLY
    try:
        cap = Decimal(raw)
    except ArithmeticError:
        raise RuntimeError(f"INTEREST_CAP_MONTHLY is not a decimal: {raw!r}") from None
    if not cap.is_finite() or not 0 <= cap <= 100:
        raise RuntimeError(f"INTEREST_CAP_MONTHLY must be a percentage in [0, 100], got {raw!r}")
    return cap


def loan_product_service(clock: Clock) -> LoanProductService:
    """Products are kept in memory (seeded at start-up); the cap comes from the environment."""
    return LoanProductService(
        uow_factory=InMemoryLoanProductStore().unit_of_work,
        clock=clock,
        interest_cap_monthly=interest_cap_monthly(),
    )


# Placeholder seed policy: author and approver are system accounts, never real staff.
SEED_POLICY_AUTHOR = Actor("system-seed", frozenset({Role.PRODUCT_MANAGER}))
SEED_POLICY_APPROVER = Actor("system-seed-approver", frozenset({Role.PRODUCT_APPROVER}))


def seed_limit_policy(credit: CreditService, data: dict[str, Any]) -> None:
    """Draft and publish the PLACEHOLDER limit policy when no policy exists yet.

    Goes through the normal service with a separate author and approver, so maker-checker holds.
    Skipped once any policy version exists (for example after a restart on PostgreSQL).
    """
    if credit.list_policies(SEED_POLICY_AUTHOR):
        return
    logger.warning(
        "Seeding the PLACEHOLDER borrowing-limit policy (author system-seed). "
        "Its amounts are drafts that need client approval (ADR 0007)."
    )
    terms = PolicyTermsInput(
        levels=tuple(LevelInput(int(lv["level"]), str(lv["limit"])) for lv in data["levels"]),
        start_level=int(data["start_level"]),
        default_after_days=int(data["default_after_days"]),
    )
    draft = credit.draft_policy(SEED_POLICY_AUTHOR, DraftPolicy("seed-limit-policy-draft", terms))
    credit.publish_policy(
        SEED_POLICY_APPROVER, PublishPolicy("seed-limit-policy-publish", draft.version)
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


def staff_settings() -> StaffSettings:
    return StaffSettings(
        admin_portal_url=os.environ.get("ADMIN_PORTAL_URL") or "http://localhost:3001"
    )


def staff_service(
    uow_factory: Callable[[], IdentityUnitOfWork], clock: Clock, email: EmailSender
) -> StaffService:
    return StaffService(
        uow_factory=uow_factory,
        clock=clock,
        hasher=Argon2PasswordHasher(),
        email=email,
        settings=staff_settings(),
    )


def kyc_settings() -> KycSettings:
    return KycSettings(
        require_selfie=(os.environ.get("KYC_REQUIRE_SELFIE") or "false").strip().lower() == "true"
    )


def identity_review_codes() -> ReviewCodeCatalog:
    # DRAFT catalogue: needs client approval before real use (see the file).
    return ReviewCodeCatalog.from_dict(load_config("identity_reason_codes.json"))


def kyc_encryption_key() -> str:
    """`KYC_ENCRYPTION_KEY` (a Fernet key). Required outside development.

    In development only, a missing key is replaced by an ephemeral one with a warning: images
    stored under it cannot be read after a restart.
    """
    key = os.environ.get("KYC_ENCRYPTION_KEY", "").strip()
    if key:
        try:
            Fernet(key)
        except ValueError:
            raise RuntimeError("KYC_ENCRYPTION_KEY is not a valid Fernet key") from None
        return key
    if os.environ.get("LENDING_ENV") == "development":
        logger.warning(
            "KYC_ENCRYPTION_KEY is not set: using an ephemeral key for this process only. "
            "ID images stored now cannot be read after a restart."
        )
        return generate_key()
    raise RuntimeError("KYC_ENCRYPTION_KEY must be set outside development")


def kyc_document_store() -> DocumentStore:
    """Encrypted ID images on disk under KYC_STORAGE_DIR (default backend/.kyc-store)."""
    root = Path(os.environ.get("KYC_STORAGE_DIR") or DEFAULT_KYC_STORAGE_DIR)
    return EncryptedDocumentStore(FilesystemDocumentStore(root), kyc_encryption_key())


def identity_verification_service(
    uow_factory: Callable[[], IdentityUnitOfWork], clock: Clock, documents: DocumentStore
) -> IdentityVerificationService:
    return IdentityVerificationService(
        uow_factory=uow_factory,
        clock=clock,
        documents=documents,
        images=PillowImageSanitizer(),
        verifier=ManualReviewVerifier(),
        reason_codes=identity_review_codes(),
        settings=kyc_settings(),
    )


def in_memory_identity_services(
    clock: Clock, email: EmailSender
) -> tuple[IdentityService, IdentityVerificationService, StaffService]:
    """Accounts, identity verification and staff in memory; images under a throwaway key."""
    uow_factory = InMemoryIdentityStore().unit_of_work
    identity = IdentityService(
        uow_factory=uow_factory,
        clock=clock,
        hasher=Argon2PasswordHasher(),
        email=email,
        settings=identity_settings(),
        google=None,
    )
    documents = EncryptedDocumentStore(InMemoryDocumentStore(), generate_key())
    return (
        identity,
        identity_verification_service(uow_factory, clock, documents),
        staff_service(uow_factory, clock, email),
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
DEMO_BORROWER_ID = UUID("00000000-0000-4000-8000-00000000de01")
DEMO_OFFICER = Actor("demo-officer-1", frozenset({Role.LOAN_OFFICER}))
_DEMO_PROFILE = ApplicantInput(
    income_source="salaried",
    monthly_income="1500000",
    existing_loans="0",
    purpose="Demo application",
    weekly_affordable_repayment="60000",
)


def _demo_id_photo() -> bytes:
    """A plain grey 800x600 JPEG standing in for an ID photo. Not a real document."""
    out = io.BytesIO()
    Image.new("RGB", (800, 600), (200, 200, 200)).save(out, format="JPEG")
    return out.getvalue()


def seed_demo_borrower(
    uow_factory: Callable[[], IdentityUnitOfWork],
    verification: IdentityVerificationService,
    clock: Clock,
) -> Actor:
    """A fake, onboarded demo borrower whose identity is verified, through the normal service.

    Safe to run again after a restart: each step is skipped once done.
    """
    with uow_factory() as uow:
        if uow.accounts.get(DEMO_BORROWER_ID) is None:
            account = Account(
                id=DEMO_BORROWER_ID,
                email="demo-borrower@example.test",
                email_verified=True,
                roles=frozenset({Role.BORROWER.value}),
                created_at=clock.now(),
            )
            account.complete_onboarding(
                full_name="Demo Borrower",
                mobile_money_number="256700000000",
                consents={
                    "privacy_notice": True,
                    "credit_reference_check": True,
                    "marketing": False,
                },
                notice_versions=dict(identity_settings().notice_versions),
                at=clock.now(),
            )
            uow.accounts.add(account)
            uow.commit()
    borrower = Actor(str(DEMO_BORROWER_ID), frozenset({Role.BORROWER}))
    status = verification.view(borrower).status
    if status in ("not_started", "in_progress", "rejected"):
        verification.save_details(
            borrower, nin="CMDEMO00000000", card_number="000000000", date_of_birth="1990-01-01"
        )
        photo = _demo_id_photo()
        verification.upload_document(borrower, kind="id_front", data=photo)
        verification.upload_document(borrower, kind="id_back", data=photo)
        status = verification.submit(borrower).status
    if status == "pending":
        verification.decide(
            DEMO_OFFICER,
            DecideIdentity(
                idempotency_key="demo-verify-identity",
                account_id=str(DEMO_BORROWER_ID),
                outcome="verify",
                reason_code="ID_OK",
                note="Demo identity",
            ),
        )
    return borrower


DEMO_CREDIT_MANAGER = Actor("demo-credit-manager", frozenset({Role.CREDIT_MANAGER}))


def seed_demo_limit(credit: CreditService, borrower: Actor) -> None:
    """Raise the fake demo borrower's limit by hand (audited) so every demo amount fits."""
    credit.adjust_limit(
        DEMO_CREDIT_MANAGER,
        AdjustLimit(
            idempotency_key="demo-borrower-limit",
            borrower_id=borrower.id,
            limit="2000000",
            reason="Demo borrower (fake data)",
        ),
    )


def seed_demo_applications(
    make_service: Callable[[Clock], OriginationService], clock: Clock, borrower: Actor
) -> None:
    """One application in each status, through the normal services (so events are recorded).

    Every command uses a fixed idempotency key, so seeding again after a restart replays.
    `borrower` must have a verified identity (see `seed_demo_borrower`).
    """
    officer = DEMO_OFFICER
    service = make_service(clock)

    def submit(svc: OriginationService, name: str, amount: str) -> str:
        command = SubmitApplication(
            idempotency_key=f"demo-submit-{name}",
            borrower_id=borrower.id,
            product_id="personal-loan",
            product_version=1,
            amount=amount,
            currency="UGX",
            term=6,
            term_unit="month",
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
    """Development app. Run: `uvicorn lending.main:create_dev_app --factory`.

    Borrowers and staff sign in with accounts (bearer sessions). Create the first admin with
    `python -m lending.main create-staff` (see backend/README.md). Development headers still
    work for operational staff roles, but never for `borrower` or `admin`.

    Stores applications in PostgreSQL when `DATABASE_URL` is set (run `alembic upgrade head`
    first), otherwise in memory, which is lost on restart. Loan products are always in memory
    and seeded from `config/dev-seed-products.json`. `LENDING_SEED_DEMO=1` adds a fake demo
    borrower with a verified identity and one demo application in each status; it never
    creates staff accounts or any account with a known password. ID images are
    encrypted with `KYC_ENCRYPTION_KEY` (ephemeral, with a warning, when unset) and stored under
    `KYC_STORAGE_DIR` (default `backend/.kyc-store`). Refuses to start unless
    `LENDING_ENV=development`, because `DevHeaderAuthenticator` lets any caller claim any identity.
    """
    if os.environ.get("LENDING_ENV") != "development":
        raise RuntimeError("create_dev_app requires LENDING_ENV=development")

    clock: Clock = SystemClock()
    products = loan_product_service(clock)
    # Development fixture only; NOT an approved lending policy.
    seed_dev_products(products, load_config("dev-seed-products.json"))

    engine = database_engine()
    uow_factory = origination_uow_factory(engine)
    identity_uow = (
        PostgresIdentityStore(engine).unit_of_work
        if engine is not None
        else InMemoryIdentityStore().unit_of_work
    )
    email = email_sender_from_env()
    identity = IdentityService(
        uow_factory=identity_uow,
        clock=clock,
        hasher=Argon2PasswordHasher(),
        email=email,
        settings=identity_settings(),
        google=google_verifier_from_env(),
    )
    verification = identity_verification_service(identity_uow, clock, kyc_document_store())
    staff = staff_service(identity_uow, clock, email)
    credit_uow = (
        PostgresCreditStore(engine).unit_of_work
        if engine is not None
        else InMemoryCreditStore().unit_of_work
    )
    credit = credit_service(credit_uow, clock, products, verification)
    # Development placeholder only; NOT an approved limit policy (ADR 0007).
    seed_limit_policy(credit, load_config("dev-seed-limit-policy.json"))
    # Borrowers and staff sign in with accounts (bearer sessions); a bearer token always wins.
    # Without one, development headers may still claim operational staff roles (scripts and
    # tests), but never `borrower` and never `admin`: staff administration needs a real account.
    authenticator = CompositeAuthenticator(
        SessionAuthenticator(identity),
        DevHeaderAuthenticator(allowed_roles=frozenset(Role) - {Role.BORROWER, Role.ADMIN}),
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
            identities=AccountIdentityDirectory(verification),
            limits=CreditLimitDirectory(credit),
        )

    if os.environ.get("LENDING_SEED_DEMO") == "1":
        borrower = seed_demo_borrower(identity_uow, verification, clock)
        seed_demo_limit(credit, borrower)
        seed_demo_applications(make_service, clock, borrower)
        OfferExpiryJob(uow_factory=uow_factory).expire_due_offers(clock.now())

    return create_app(
        origination_service=make_service(clock),
        authenticator=authenticator,
        loan_product_service=products,
        identity_service=identity,
        identity_verification_service=verification,
        staff_service=staff,
        credit_service=credit,
    )


def create_staff_command(
    service: StaffService, *, email: str, name: str, roles: str, out: Any = None
) -> int:
    """`create-staff`: print the one-time set-password link (it is also emailed)."""
    out = sys.stdout if out is None else out
    wanted = [r.strip() for r in roles.split(",") if r.strip()]
    try:
        invite = service.invite_from_cli(email=email, full_name=name, roles=wanted)
    except (ApplicationError, DomainError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    member = invite.member
    if invite.reissued:
        print(
            f"{member.email} already has a staff account (roles: {','.join(member.roles)}); "
            "roles were not changed. A new set-password link replaces any earlier one and "
            "signs out existing sessions once used.",
            file=out,
        )
    else:
        print(
            f"created staff account {member.id} for {member.email} ({','.join(member.roles)})",
            file=out,
        )
    print("one-time set-password link (single use, expires in 72 hours):", file=out)
    print(invite.link, file=out)
    return 0


def _cli_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m lending.main")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("expire-offers", help="expire approved offers past their deadline")
    staff = commands.add_parser(
        "create-staff",
        help="invite a staff member (the first admin, or emergencies) and print the link",
    )
    staff.add_argument("--email", required=True)
    staff.add_argument("--name", required=True, help="full name, 2 to 100 characters")
    staff.add_argument(
        "--roles", required=True, help="comma-separated staff roles, e.g. admin or loan_officer"
    )
    return parser


def cli(argv: Sequence[str] | None = None) -> int:
    """Operational commands. Run: `python -m lending.main expire-offers` or
    `python -m lending.main create-staff --email E --name N --roles r1,r2`.

    Lives in the composition root because it wires adapters (ADR 0001 allows that only here).
    """
    args = list(sys.argv[1:] if argv is None else argv)
    try:
        parsed = _cli_parser().parse_args(args)
    except SystemExit as exit_:
        return 2 if exit_.code not in (0, None) else 0
    if parsed.command == "expire-offers":
        expired = OfferExpiryJob(uow_factory=origination_uow_factory()).expire_due_offers(
            SystemClock().now()
        )
        print(f"expired {expired} offers")
        return 0
    engine = database_engine()
    if engine is None:
        print(
            "error: set DATABASE_URL; staff accounts must be stored in PostgreSQL", file=sys.stderr
        )
        return 2
    try:
        service = staff_service(
            PostgresIdentityStore(engine).unit_of_work, SystemClock(), email_sender_from_env()
        )
        return create_staff_command(
            service, email=parsed.email, name=parsed.name, roles=parsed.roles
        )
    finally:
        engine.dispose()


if __name__ == "__main__":
    raise SystemExit(cli())
