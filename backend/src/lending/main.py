"""Composition root: the only module that wires adapters to application services."""

from __future__ import annotations

import argparse
import hmac
import io
import json
import logging
import os
import re
import sys
import threading
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any
from uuid import UUID

from cryptography.fernet import Fernet
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from PIL import Image
from sqlalchemy import Engine, text
from starlette.middleware.gzip import GZipMiddleware

from lending.credit.application.commands import (
    AdjustLimit,
    DraftPolicy,
    LevelInput,
    PolicyTermsInput,
    PublishPolicy,
)
from lending.credit.application.contracts import LoanTermsFacts
from lending.credit.application.errors import NoLimitPolicy
from lending.credit.application.ports import UnitOfWork as CreditUnitOfWork
from lending.credit.application.service import DEFAULT_INTEREST_CAP_MONTHLY, CreditService
from lending.credit.domain.ladder import LoanClosed, LoanOutcome
from lending.credit.infrastructure.in_memory import InMemoryCreditStore
from lending.credit.infrastructure.postgres import PostgresCreditStore
from lending.credit.presentation.http import borrowers_router as borrower_limits_router
from lending.credit.presentation.http import me_router as my_limit_router
from lending.credit.presentation.http import policies_router as limit_policies_router
from lending.identity.application.avatar_service import AvatarService
from lending.identity.application.customer_service import CustomerService
from lending.identity.application.phone_codes import CodeTokenVerifier, PhoneCodeService
from lending.identity.application.ports import (
    DocumentStore,
    EmailSender,
    GoogleTokenVerifier,
    IdentityVerifier,
)
from lending.identity.application.ports import UnitOfWork as IdentityUnitOfWork
from lending.identity.application.registry_verifier import RegistryVerifier
from lending.identity.application.service import IdentityService
from lending.identity.application.settings import IdentitySettings, KycSettings, StaffSettings
from lending.identity.application.staff_service import StaffService
from lending.identity.application.verification_service import (
    DecideIdentity,
    IdentityVerificationService,
)
from lending.identity.domain.account import Account, BorrowerProfile, generate_invite_code
from lending.identity.domain.registry_review import ReviewMode
from lending.identity.domain.review_codes import ReviewCodeCatalog
from lending.identity.infrastructure.documents import (
    EncryptedDocumentStore,
    FilesystemDocumentStore,
    InMemoryDocumentStore,
    PostgresDocumentStore,
    generate_key,
)
from lending.identity.infrastructure.fake_registry import FakeNationalIdRegistry
from lending.identity.infrastructure.fake_sms import InMemoryPhoneTokenVerifier
from lending.identity.infrastructure.firebase import (
    FirebasePhoneTokenVerifier,
    FirebaseTokenVerifier,
)
from lending.identity.infrastructure.gnugrid import GnuGridRegistry, GnuGridSettings
from lending.identity.infrastructure.images import PillowImageSanitizer
from lending.identity.infrastructure.in_memory import InMemoryIdentityStore
from lending.identity.infrastructure.iotec_verify import IotecVerifyRegistry, IotecVerifySettings
from lending.identity.infrastructure.mail import (
    ConsoleEmailSender,
    InMemoryEmailSender,
    SmtpEmailSender,
    SmtpSettings,
)
from lending.identity.infrastructure.passwords import Argon2PasswordHasher
from lending.identity.infrastructure.phone_codes import (
    InMemoryPhoneCodeStore,
    PostgresPhoneCodeStore,
)
from lending.identity.infrastructure.postgres import PostgresIdentityStore
from lending.identity.infrastructure.verifiers import AllowlistVerifier, ManualReviewVerifier
from lending.identity.presentation.avatar_http import me_router as my_avatar_router
from lending.identity.presentation.avatar_http import staff_router as customer_avatar_router
from lending.identity.presentation.customer_http import router as customers_router
from lending.identity.presentation.http import router as identity_router
from lending.identity.presentation.payment_methods_http import router as payment_methods_router
from lending.identity.presentation.staff_http import router as staff_router
from lending.identity.presentation.verification_http import me_router as my_identity_router
from lending.identity.presentation.verification_http import (
    staff_router as identity_reviews_router,
)
from lending.notifications.application.notifier import Notifier, Senders
from lending.notifications.application.ports import (
    BorrowerContacts,
    DueLoan,
    DueLoans,
    ExpiringOffer,
    ExpiringOffers,
    PushSender,
    SmsSender,
    UnfinishedSignup,
    UnfinishedSignups,
)
from lending.notifications.application.ports import EmailSender as NotifyEmailSender
from lending.notifications.application.relay import OutboxRelay
from lending.notifications.application.reminders import ReminderJob
from lending.notifications.application.service import NotificationService
from lending.notifications.domain.notification import Contact
from lending.notifications.infrastructure.africastalking import (
    AfricasTalkingSettings,
    AfricasTalkingSms,
)
from lending.notifications.infrastructure.fakes import (
    FakeEmailSender,
    FakePushSender,
    FakeSmsSender,
)
from lending.notifications.infrastructure.fcm import FcmPushSender, load_service_account
from lending.notifications.infrastructure.in_memory import InMemoryNotificationStore
from lending.notifications.infrastructure.postgres import PostgresNotificationStore
from lending.notifications.infrastructure.smtp_email import SmtpEmailSender as NotifySmtpSender
from lending.notifications.infrastructure.smtp_email import SmtpSettings as NotifySmtpSettings
from lending.notifications.presentation.http import me_router as my_notifications_router
from lending.notifications.presentation.http import staff_router as notifications_staff_router
from lending.origination.application.commands import (
    AcceptOffer,
    ApplicantInput,
    DecideApplication,
    SubmitApplication,
)
from lending.origination.application.credit_checks import CreditBureau, CreditCheckService
from lending.origination.application.expire_offers import OfferExpiryJob
from lending.origination.application.ports import (
    BorrowerIdentity,
    BorrowerLimit,
    UnitOfWork,
)
from lending.origination.application.service import OriginationService
from lending.origination.application.settings import OriginationSettings
from lending.origination.application.views import ApplicationView
from lending.origination.domain.loan_application import ProductTerms, QuoteFee
from lending.origination.domain.reason_codes import ReasonCodeCatalog
from lending.origination.infrastructure.credit_check_store import (
    InMemoryCreditCheckStore,
    PostgresCreditCheckStore,
)
from lending.origination.infrastructure.gnugrid_scores import (
    GnuGridCreditScores,
    GnuGridScoreSettings,
)
from lending.origination.infrastructure.in_memory import InMemoryOriginationStore
from lending.origination.infrastructure.postgres import (
    PostgresOriginationStore,
    create_origination_engine,
)
from lending.origination.presentation.http import me_router as my_applications_router
from lending.origination.presentation.http import router as origination_router
from lending.origination.presentation.quotes_http import router as quotes_router
from lending.origination.presentation.staff_http import router as origination_staff_router
from lending.privacy.application.ports import UnitOfWork as PrivacyUnitOfWork
from lending.privacy.application.service import DataRightsService
from lending.privacy.infrastructure.in_memory import InMemoryPrivacyStore
from lending.privacy.infrastructure.postgres import PostgresPrivacyStore
from lending.privacy.presentation.http import me_router as my_data_requests_router
from lending.privacy.presentation.http import staff_router as data_requests_staff_router
from lending.servicing.application.follow_ups import FollowUpService
from lending.servicing.application.ports import (
    AcceptedInstalment,
    AcceptedOffer,
    CardCheckout,
    MobileMoney,
)
from lending.servicing.application.ports import UnitOfWork as ServicingUnitOfWork
from lending.servicing.application.service import ServicingService
from lending.servicing.infrastructure.card_checkout import (
    DEFAULT_PUBLIC_API_URL,
    FakeCardCheckout,
    UnconfiguredCardCheckout,
)
from lending.servicing.infrastructure.fake_mobile_money import (
    FakeMobileMoney,
    UnconfiguredMobileMoney,
)
from lending.servicing.infrastructure.flutterwave import (
    FlutterwaveCardCheckout,
    FlutterwaveMobileMoney,
    FlutterwaveSettings,
)
from lending.servicing.infrastructure.follow_up_store import (
    InMemoryFollowUpStore,
    PostgresFollowUpStore,
)
from lending.servicing.infrastructure.in_memory import InMemoryServicingStore
from lending.servicing.infrastructure.iotec import IotecMobileMoney, IotecSettings
from lending.servicing.infrastructure.postgres import PostgresServicingStore
from lending.servicing.infrastructure.test_number_money import TestNumberMobileMoney
from lending.servicing.presentation.dev_card_checkout import install_dev_card_checkout
from lending.servicing.presentation.http import card_return_router
from lending.servicing.presentation.http import me_router as my_loans_router
from lending.servicing.presentation.http import reports_router as servicing_reports_router
from lending.servicing.presentation.http import staff_router as loans_staff_router
from lending.shared.application.errors import ApplicationError
from lending.shared.application.outbox import OutboxFeed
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
from lending.shared.presentation.body_limit import BodyLimitMiddleware
from lending.shared.presentation.errors import install_error_handlers
from lending.shared.presentation.timing import RequestTimingMiddleware
from lending.support.application.assistant_ports import (
    BorrowerAssistantToolbox,
    BorrowerToolboxFactory,
    KnowledgeBase,
)
from lending.support.application.assistant_service import AssistantService
from lending.support.application.service import SupportService
from lending.support.infrastructure.assistant_in_memory import InMemoryConversationStore
from lending.support.infrastructure.assistant_knowledge import MarkdownKnowledgeBase
from lending.support.infrastructure.assistant_llm import build_assistant_llm_from_env
from lending.support.infrastructure.assistant_postgres import PostgresConversationStore
from lending.support.infrastructure.in_memory import InMemorySupportStore
from lending.support.infrastructure.postgres import PostgresSupportStore
from lending.support.presentation.assistant_http import router as assistant_router
from lending.support.presentation.http import me_router as my_support_router
from lending.support.presentation.http import staff_router as support_staff_router

logger = logging.getLogger(__name__)

BACKEND_ROOT = Path(__file__).resolve().parents[2]
# backend/config, next to src/; override with LENDING_CONFIG_DIR (e.g. in a container image).
DEFAULT_CONFIG_DIR = BACKEND_ROOT / "config"
# Encrypted ID images in development; override with KYC_STORAGE_DIR. Gitignored.
DEFAULT_KYC_STORAGE_DIR = BACKEND_ROOT / ".kyc-store"
ALEMBIC_INI = BACKEND_ROOT / "alembic.ini"


def config_dir() -> Path:
    return Path(os.environ.get("LENDING_CONFIG_DIR", str(DEFAULT_CONFIG_DIR)))


def load_config(name: str) -> Any:
    return json.loads((config_dir() / name).read_text(encoding="utf-8"))


class LevelLateFees:
    """Servicing's `LateFeePolicy` port (ADR 0033): the late fee of the loan's level."""

    def __init__(self, credit: CreditService) -> None:
        self._credit = credit

    def percent_for(self, product_id: str) -> Decimal:
        match = re.fullmatch(r"level-([1-9][0-9]?)", product_id)
        return Decimal(0) if match is None else self._credit.late_fee_percent(int(match.group(1)))


class LevelTermsCatalog:
    """Origination's `ProductCatalog` port, served by the credit context (ADR 0032).

    Loan terms are named "level-N" with the pricing version: one level's price in one published
    (or retired) version of the level policy. Every level lends for 1 to 4 weeks, one payment a
    week; the fee is a percentage of the amount, taken from the payout.
    """

    def __init__(self, credit: CreditService) -> None:
        self._credit = credit

    def get_terms(self, product_id: str, version: int) -> ProductTerms | None:
        match = re.fullmatch(r"level-([1-9][0-9]?)", product_id)
        if match is None:
            return None
        facts = self._credit.terms_at(version, int(match.group(1)))
        if facts is None:
            return None
        return level_product_terms(facts)


def level_product_terms(facts: LoanTermsFacts) -> ProductTerms:
    fee = Decimal(facts.fee_percent)
    return ProductTerms(
        product_id=facts.terms_id,
        version=facts.policy_version,
        min_amount=Money.of(facts.min_amount, facts.currency),
        max_amount=Money.of(facts.max_amount, facts.currency),
        term_unit="day",
        allowed_terms=tuple(7 * w for w in facts.weeks),
        repayment_style="weekly_instalments",
        open_for_applications=True,
        monthly_interest_rate=Decimal(facts.monthly_interest_rate),
        interest_basis="flat",
        fees=(QuoteFee("Processing fee", "percentage", fee),) if fee > 0 else (),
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
            payout_number_proven=facts.payout_number is not None,
        )


class CreditLimitDirectory:
    """Origination's `BorrowingLimits` port, served by the credit context's contract."""

    def __init__(self, credit: CreditService) -> None:
        self._credit = credit

    def get(self, borrower_id: str) -> BorrowerLimit | None:
        facts = self._credit.limit_facts(borrower_id)
        if facts is None:
            return None
        terms = self._credit.loan_terms(borrower_id)
        return BorrowerLimit(
            limit=Money.of(facts.limit, facts.currency),
            frozen=facts.frozen,
            terms_id=terms.terms_id if terms is not None else None,
            terms_version=terms.policy_version if terms is not None else None,
        )


class ServicingOpenLoans:
    """Origination's `OpenLoans` port, served by the servicing context (ADR 0018).

    Servicing is composed after origination, so the service is attached once it exists.
    Until then no loan counts as open.
    """

    def __init__(self) -> None:
        self.servicing: ServicingService | None = None

    def has_open_loan(self, borrower_id: str) -> bool:
        return self.servicing is not None and self.servicing.has_open_loan(borrower_id)


class OriginationAcceptedOffers:
    """Servicing's `AcceptedOffers` port, served by the origination context's contract."""

    def __init__(self, origination: OriginationService) -> None:
        self._origination = origination

    def accepted(self, borrower_id: str | None) -> list[AcceptedOffer]:
        return [
            AcceptedOffer(
                application_id=f.application_id,
                borrower_id=f.borrower_id,
                product_id=f.product_id,
                currency=f.currency,
                principal=f.principal,
                amount_received=f.amount_received,
                fees=f.fees,
                total_interest=f.total_interest,
                total_repayable=f.total_repayable,
                accepted_at=f.accepted_at,
                instalments=tuple(
                    AcceptedInstalment(i.number, i.due_date, i.amount) for i in f.instalments
                ),
            )
            for f in self._origination.accepted_offers(borrower_id)
        ]


class SignInPayoutNumbers:
    """Servicing's `PayoutNumbers` port: the SMS-proven sign-in number (identity context)."""

    def __init__(self, verification: IdentityVerificationService) -> None:
        self._verification = verification

    def number_for(self, borrower_id: str) -> str | None:
        facts = self._verification.borrower_identity(borrower_id)
        if facts is None:
            return None
        # Only a proven number (ADR 0022): an email account must verify its phone first.
        return facts.payout_number


class CreditLoanOutcomes:
    """Servicing's `LoanOutcomes` port: a closed loan updates the credit ladder."""

    def __init__(self, credit: CreditService) -> None:
        self._credit = credit

    def loan_closed(self, loan_id: str, borrower_id: str, outcome: str, at: datetime) -> None:
        self._credit.record_loan_closed(
            LoanClosed(
                loan_id=loan_id,
                borrower_id=borrower_id,
                outcome=LoanOutcome(outcome),
                occurred_at=at,
            )
        )


def mobile_money_from_env(fake_allowed: bool) -> tuple[MobileMoney, bool]:
    """The mobile money provider and whether payouts may be sent.

    `LENDING_MOBILE_MONEY` picks one: `flutterwave`, `iotec` or `fake` (development only). When it
    is unset, Flutterwave is used if `FLUTTERWAVE_SECRET_KEY` is set, then ioTec Pay if its
    `IOTEC_*` keys are set, then the fake provider in development.

    Test credentials (a Flutterwave `_TEST` key, `IOTEC_MODE=sandbox`) move only test money and
    are enabled in development, and online once a human approves with `LENDING_PAYOUTS_APPROVED=1`.
    Live credentials keep payouts held until a human sets `LENDING_PAYOUTS_APPROVED=1`
    (AGENTS.md, ADR 0004). Production without a provider holds
    every payout.
    """
    env = os.environ
    approved = env.get("LENDING_PAYOUTS_APPROVED", "").strip() == "1"
    flutterwave_key = env.get("FLUTTERWAVE_SECRET_KEY", "").strip()
    iotec = tuple(
        env.get(n, "").strip()
        for n in ("IOTEC_CLIENT_ID", "IOTEC_CLIENT_SECRET", "IOTEC_WALLET_ID")
    )
    choice = env.get("LENDING_MOBILE_MONEY", "").strip()
    if not choice:
        choice = "flutterwave" if flutterwave_key else "iotec" if all(iotec) else "fake"
    if choice == "flutterwave" and flutterwave_key:
        test = "_TEST" in flutterwave_key
        money: MobileMoney = FlutterwaveMobileMoney(
            FlutterwaveSettings(
                flutterwave_key,
                env.get("FLUTTERWAVE_CUSTOMER_EMAIL", "").strip() or "customers@lendwise.example",
                test_mode=test,
            )
        )
        # Test mode moves only sandbox money: on in development, and online once a human approves
        # it with LENDING_PAYOUTS_APPROVED=1 (matching ioTec sandbox); live always needs that flag.
        return money, (fake_allowed or approved) if test else approved
    if choice == "iotec" and all(iotec):
        sandbox = env.get("IOTEC_MODE", "sandbox").strip() != "live"
        money = IotecMobileMoney(IotecSettings(iotec[0], iotec[1], iotec[2], sandbox=sandbox))
        # Sandbox moves only test money: on in development, and online once a human approves
        # it with LENDING_PAYOUTS_APPROVED=1 (owner, 2026-11-23); live always needs that flag.
        return money, (fake_allowed or approved) if sandbox else approved
    if choice == "fake" and fake_allowed and env.get("LENDING_FAKE_MOBILE_MONEY", "1") == "1":
        return FakeMobileMoney(), True
    return UnconfiguredMobileMoney(), False


def public_api_url() -> str:
    """`PUBLIC_API_URL`: where browsers reach this API (the card checkout return page)."""
    return (os.environ.get("PUBLIC_API_URL", "").strip() or DEFAULT_PUBLIC_API_URL).rstrip("/")


def card_checkout_from_env(fake_allowed: bool) -> CardCheckout:
    """The card checkout follows the mobile money provider (ADR 0017).

    The fake provider gets the fake checkout (development only); Flutterwave gets Flutterwave
    Standard, with the same key rules as payouts (a `_TEST` key in development, or online with
    `LENDING_PAYOUTS_APPROVED=1`; a live key only with `LENDING_PAYOUTS_APPROVED=1`). Anything
    else has no card payments.
    """
    money, enabled = mobile_money_from_env(fake_allowed)
    if isinstance(money, FakeMobileMoney) and enabled:
        return FakeCardCheckout(public_api_url())
    if isinstance(money, FlutterwaveMobileMoney) and enabled:
        env = os.environ
        key = env.get("FLUTTERWAVE_SECRET_KEY", "").strip()
        return FlutterwaveCardCheckout(
            FlutterwaveSettings(
                key,
                env.get("FLUTTERWAVE_CUSTOMER_EMAIL", "").strip() or "customers@lendwise.example",
                test_mode="_TEST" in key,
            ),
            redirect_url=f"{public_api_url()}/v1/payments/card/return",
        )
    return UnconfiguredCardCheckout()


class AccountBorrowerDirectory:
    """Credit's `BorrowerDirectory` port: any existing account id (identity context)."""

    def __init__(self, verification: IdentityVerificationService) -> None:
        self._verification = verification

    def is_borrower(self, borrower_id: str) -> bool:
        return self._verification.borrower_identity(borrower_id) is not None


def credit_service(
    uow_factory: Callable[[], CreditUnitOfWork],
    clock: Clock,
    verification: IdentityVerificationService,
) -> CreditService:
    return CreditService(
        uow_factory=uow_factory,
        clock=clock,
        borrowers=AccountBorrowerDirectory(verification),
        interest_cap=interest_cap_monthly(),
    )


class IdentityBorrowerContacts:
    """Notifications' `BorrowerContacts` port, served by the identity context's contract."""

    def __init__(self, verification: IdentityVerificationService) -> None:
        self._verification = verification

    def contact_for(self, borrower_id: str) -> Contact | None:
        facts = self._verification.borrower_contact(borrower_id)
        if facts is None:
            return None
        return Contact(
            phone=facts.phone, email=facts.email, marketing_opt_in=facts.marketing_opt_in
        )


class IdentityUnfinishedSignups:
    """Notifications' `UnfinishedSignups` port, served by the identity context's contract."""

    def __init__(self, verification: IdentityVerificationService) -> None:
        self._verification = verification

    def unfinished_between(self, start: datetime, end: datetime) -> list[UnfinishedSignup]:
        return [
            UnfinishedSignup(f.account_id, f.signed_up_at, f.name)
            for f in self._verification.unfinished_signups(start, end)
        ]


class ServicingDueLoans:
    """Notifications' `DueLoans` port, served by the servicing context's contract."""

    def __init__(self, servicing: ServicingService) -> None:
        self._servicing = servicing

    def due_facts(self, today: str) -> list[DueLoan]:
        return [
            DueLoan(
                loan_id=f.loan_id,
                borrower_id=f.borrower_id,
                currency=f.currency,
                instalment_number=f.instalment_number,
                due_date=f.due_date,
                amount_due=f.amount_due,
                days_overdue=f.days_overdue,
            )
            for f in self._servicing.due_facts(date.fromisoformat(today))
        ]


class OriginationExpiringOffers:
    """Notifications' `ExpiringOffers` port, served by the origination context's contract."""

    def __init__(self, origination: OriginationService) -> None:
        self._origination = origination

    def expiring_before(self, now: datetime, cutoff: datetime) -> list[ExpiringOffer]:
        return [
            ExpiringOffer(f.application_id, f.borrower_id, f.amount, f.currency, f.expires_at)
            for f in self._origination.offers_expiring(now, cutoff)
        ]


NOTIFY_CHOICES = {
    "NOTIFY_PUSH": ("fcm", "fake", "off"),
    "NOTIFY_SMS": ("africastalking", "fake", "off"),
    "NOTIFY_EMAIL": ("smtp", "fake", "off"),
}


def _notify_choice(name: str, default: str) -> str:
    value = os.environ.get(name, "").strip().lower() or default
    if value not in NOTIFY_CHOICES[name]:
        raise ConfigurationError(f"{name} must be one of {', '.join(NOTIFY_CHOICES[name])}")
    return value


def _fcm_configured() -> bool:
    env = os.environ
    return bool(
        env.get("FCM_SERVICE_ACCOUNT_JSON", "").strip()
        or env.get("FCM_SERVICE_ACCOUNT_FILE", "").strip()
    )


def notification_senders_from_env(fake_allowed: bool) -> Senders:
    """The push, SMS and email channels for notifications (ADR 0012).

    `NOTIFY_PUSH`: `fcm` (needs `FCM_SERVICE_ACCOUNT_JSON` or `FCM_SERVICE_ACCOUNT_FILE`),
    `fake` or `off`. `NOTIFY_SMS`: `africastalking` (needs `AFRICASTALKING_USERNAME` and
    `AFRICASTALKING_API_KEY`; development may only use the `sandbox` username), `fake` or `off`.
    `NOTIFY_EMAIL`: `smtp` (the `SMTP_*` settings), `fake` or `off`. Defaults: in development
    push and SMS are fake and email is SMTP when `SMTP_PASSWORD` is set, else fake; elsewhere
    push is FCM when configured, SMS is off and email is SMTP. Fakes are development only.
    """
    env = os.environ
    fake_or_off = "fake" if fake_allowed else "off"
    push_choice = _notify_choice(
        "NOTIFY_PUSH", "fcm" if _fcm_configured() and not fake_allowed else fake_or_off
    )
    sms_choice = _notify_choice("NOTIFY_SMS", fake_or_off)
    email_choice = _notify_choice(
        "NOTIFY_EMAIL", "smtp" if env.get("SMTP_PASSWORD") else fake_or_off
    )
    for name, choice in (
        ("NOTIFY_PUSH", push_choice),
        ("NOTIFY_SMS", sms_choice),
        ("NOTIFY_EMAIL", email_choice),
    ):
        if choice == "fake" and not fake_allowed:
            raise ConfigurationError(f"{name}=fake is for create_dev_app only")

    push: PushSender | None = None
    if push_choice == "fcm":
        try:
            account = load_service_account(
                json_text=env.get("FCM_SERVICE_ACCOUNT_JSON", "").strip() or None,
                path=env.get("FCM_SERVICE_ACCOUNT_FILE", "").strip() or None,
            )
            push = FcmPushSender(account)
        except (ValueError, OSError):
            logger.warning("NOTIFY_PUSH=fcm but the FCM service account is missing; push off.")
    elif push_choice == "fake":
        push = FakePushSender()
    sms: SmsSender | None = FakeSmsSender() if sms_choice == "fake" else None
    if sms_choice == "africastalking":
        username = env.get("AFRICASTALKING_USERNAME", "").strip()
        api_key = env.get("AFRICASTALKING_API_KEY", "").strip()
        if not (username and api_key):
            raise ConfigurationError(
                "NOTIFY_SMS=africastalking needs AFRICASTALKING_USERNAME and AFRICASTALKING_API_KEY"
            )
        if (
            fake_allowed
            and username != "sandbox"
            and os.environ.get("LENDING_ALLOW_LIVE_SMS") != "1"
        ):
            # The development server must never text real people by default.
            raise ConfigurationError(
                "development may only use the Africa's Talking sandbox "
                "(set LENDING_ALLOW_LIVE_SMS=1 to allow real SMS)"
            )
        sms = AfricasTalkingSms(
            AfricasTalkingSettings(
                username=username,
                api_key=api_key,
            )
        )
    email: NotifyEmailSender | None = None
    if email_choice == "fake":
        email = FakeEmailSender()
    elif email_choice == "smtp":
        if env.get("SMTP_PASSWORD"):
            user = env.get("SMTP_USER", "")
            email = NotifySmtpSender(
                NotifySmtpSettings(
                    host=env.get("SMTP_HOST") or "smtp.gmail.com",
                    port=int(env.get("SMTP_PORT") or "587"),
                    username=user,
                    password=env["SMTP_PASSWORD"],
                    sender=env.get("SMTP_FROM") or user,
                    starttls=(env.get("SMTP_STARTTLS") or "true").lower() != "false",
                )
            )
        else:
            logger.warning("NOTIFY_EMAIL=smtp but SMTP_PASSWORD is not set; email off.")
    return Senders(push=push, sms=sms, email=email)


@dataclass(frozen=True, slots=True)
class Notifications:
    service: NotificationService
    relay: OutboxRelay
    reminders: ReminderJob


def notifications_context(
    *,
    store: InMemoryNotificationStore | PostgresNotificationStore,
    feeds: dict[str, OutboxFeed],
    senders: Senders,
    clock: Clock,
    contacts: BorrowerContacts,
    due: DueLoans,
    offers: ExpiringOffers,
    signups: UnfinishedSignups | None = None,
) -> Notifications:
    notifier = Notifier(
        notifications=store.notifications,
        deliveries=store.deliveries,
        devices=store.devices,
        preferences=store.preferences,
        contacts=contacts,
        senders=senders,
        clock=clock,
    )
    return Notifications(
        service=NotificationService(
            notifications=store.notifications,
            devices=store.devices,
            preferences=store.preferences,
            contacts=contacts,
            deliveries=store.deliveries,
            clock=clock,
            sms=senders.sms,
            push=senders.push,
        ),
        relay=OutboxRelay(feeds=feeds, cursors=store.cursors, notifier=notifier, clock=clock),
        reminders=ReminderJob(loans=due, offers=offers, notifier=notifier, signups=signups),
    )


class JobRunner:
    """Every scheduled job, in order; one failing job never stops the others.

    Offers expire and loans settle first, so the relay then tells borrowers in the same run.
    """

    def __init__(
        self,
        *,
        clock: Clock,
        offer_expiry: OfferExpiryJob,
        servicing: ServicingService,
        notifications: Notifications,
        origination: OriginationService | None = None,
        credit_checks: CreditCheckService | None = None,
    ) -> None:
        self._clock = clock
        self._origination = origination
        self._credit_checks = credit_checks
        self._offer_expiry = offer_expiry
        self._servicing = servicing
        self._notifications = notifications
        self._lock = threading.Lock()

    def run(self) -> dict[str, Any]:
        counts: dict[str, Any] = {}
        failed: list[str] = []

        def step(name: str, work: Callable[[], dict[str, int]]) -> None:
            try:
                counts.update(work())
            except Exception:
                logger.exception("scheduled job %s failed", name)
                failed.append(name)

        def servicing() -> dict[str, int]:
            done = self._servicing.run_due_work()
            return {"loans_opened": done.opened, "payments_updated": done.updated}

        with self._lock:
            step(
                "offer_expiry",
                lambda: {"offers_expired": self._offer_expiry.expire_due_offers(self._now())},
            )
            step(
                "test_auto_approve",
                lambda: {
                    "test_auto_approved": self._origination.auto_approve_test_numbers()
                    if self._origination
                    else 0
                },
            )
            step(
                "credit_checks",
                lambda: {
                    "credit_checks": self._credit_checks.run_due() if self._credit_checks else 0
                },
            )
            step("servicing", servicing)
            step("relay", lambda: {"notified": self._notifications.relay.run()})
            step(
                "reminders",
                lambda: {"reminders": self._notifications.reminders.run(self._now())},
            )
        counts["failed"] = failed
        return counts

    def _now(self) -> datetime:
        return self._clock.now()


def install_jobs_endpoint(app: FastAPI, jobs: JobRunner) -> None:
    """`POST /internal/jobs/run` for the scheduler, with header `X-Jobs-Secret` = `JOBS_SECRET`.

    404 while `JOBS_SECRET` is unset (the route then does not exist for callers); 401 for a
    missing or wrong secret (compared in constant time).
    """

    @app.post("/internal/jobs/run", include_in_schema=False, response_model=None)
    def run_jobs(request: Request) -> JSONResponse:
        secret = os.environ.get("JOBS_SECRET", "").strip()
        if not secret:
            return JSONResponse({"error": "not_found", "detail": "Not Found"}, status_code=404)
        given = request.headers.get("X-Jobs-Secret", "")
        if not hmac.compare_digest(given.encode(), secret.encode()):
            return JSONResponse(
                {"error": "unauthorized", "detail": "wrong jobs secret"}, status_code=401
            )
        return JSONResponse(jobs.run(), headers={"Cache-Control": "no-store"})


def start_jobs_loop(jobs: JobRunner, interval_seconds: float) -> threading.Event:
    """Run the jobs every `interval_seconds` on a daemon thread; set the event to stop."""
    stop = threading.Event()

    def loop() -> None:
        while not stop.wait(interval_seconds):
            jobs.run()

    threading.Thread(target=loop, name="lending-jobs", daemon=True).start()
    return stop


# Routes that take file uploads; their bodies are size-limited before parsing (ADR 0022).
UPLOAD_PATHS = ("/v1/me/identity/documents",)


def create_app(
    *,
    origination_service: OriginationService,
    authenticator: Authenticator,
    identity_service: IdentityService | None = None,
    identity_verification_service: IdentityVerificationService | None = None,
    staff_service: StaffService | None = None,
    customer_service: CustomerService | None = None,
    avatar_service: AvatarService | None = None,
    credit_service: CreditService | None = None,
    servicing_service: ServicingService | None = None,
    follow_up_service: FollowUpService | None = None,
    notification_service: NotificationService | None = None,
    jobs: JobRunner | None = None,
    data_rights_service: DataRightsService | None = None,
    support_service: SupportService | None = None,
    assistant_service: AssistantService | None = None,
    readiness: Callable[[], str | None] | None = None,
    phone_code_service: PhoneCodeService | None = None,
) -> FastAPI:
    """Wire the HTTP app. Identity and its verification must share one store, so pass both
    or neither (neither: in-memory, with an ephemeral encryption key; tests only).

    Staff administration, the staff customer reads and profile photos also share that store:
    they are built alongside the in-memory identity services, and otherwise mounted only when
    `staff_service` / `customer_service` / `avatar_service` is passed.

    `jobs` adds `POST /internal/jobs/run` (see `install_jobs_endpoint`).

    `readiness` backs `/readyz`: it returns `None` when the app can serve traffic, otherwise a
    short reason code. `/healthz` (and the older `/health`) never touch the database.
    """
    if (identity_service is None) != (identity_verification_service is None):
        raise ValueError("pass identity_service and identity_verification_service together")
    if identity_service is None or identity_verification_service is None:
        if any(s is not None for s in (staff_service, customer_service, avatar_service)):
            raise ValueError(
                "staff, customer and avatar services need the identity store they share"
            )
        (
            identity_service,
            identity_verification_service,
            staff_service,
            customer_service,
            avatar_service,
        ) = in_memory_identity_services(SystemClock(), InMemoryEmailSender())
    if credit_service is None:
        # No policy is published in this default store, so limit reads answer 503 until one is.
        credit_service = CreditService(
            uow_factory=InMemoryCreditStore().unit_of_work,
            clock=SystemClock(),
            borrowers=AccountBorrowerDirectory(identity_verification_service),
        )
    if servicing_service is None:
        # Payouts held: no provider is connected in this default wiring.
        default_servicing = InMemoryServicingStore()
        follow_up_service = follow_up_service or FollowUpService(
            uow_factory=default_servicing.unit_of_work,
            store=InMemoryFollowUpStore(),
            clock=SystemClock(),
        )
        servicing_service = ServicingService(
            uow_factory=default_servicing.unit_of_work,
            clock=SystemClock(),
            offers=OriginationAcceptedOffers(origination_service),
            numbers=SignInPayoutNumbers(identity_verification_service),
            money=UnconfiguredMobileMoney(),
            outcomes=CreditLoanOutcomes(credit_service),
            payouts_enabled=False,
        )
    if notification_service is None:
        # In-memory inbox with every outside channel off.
        memory = InMemoryNotificationStore()
        notification_service = NotificationService(
            notifications=memory.notifications,
            devices=memory.devices,
            preferences=memory.preferences,
            contacts=IdentityBorrowerContacts(identity_verification_service),
            deliveries=memory.deliveries,
            clock=SystemClock(),
        )
    app = FastAPI(title="Digital Lending System")
    app.state.notification_service = notification_service
    if data_rights_service is None:
        data_rights_service = DataRightsService(
            uow_factory=InMemoryPrivacyStore().unit_of_work, clock=SystemClock()
        )
    app.state.data_rights_service = data_rights_service
    if support_service is None:
        support_service = SupportService(
            uow_factory=InMemorySupportStore().unit_of_work, clock=SystemClock()
        )
    app.state.support_service = support_service
    if assistant_service is None:
        assistant_service = AssistantService(
            store=InMemoryConversationStore(),
            knowledge=MarkdownKnowledgeBase.load_from_dir(config_dir() / "knowledge"),
            llm=build_assistant_llm_from_env(),
            clock=SystemClock().now,
        )
    app.state.assistant_service = assistant_service
    app.state.credit_service = credit_service
    app.state.servicing_service = servicing_service
    app.state.follow_up_service = follow_up_service
    app.state.origination_service = origination_service
    app.state.authenticator = authenticator
    app.state.identity_service = identity_service
    app.state.phone_code_service = phone_code_service
    app.state.identity_verification_service = identity_verification_service
    app.state.staff_service = staff_service
    app.state.customer_service = customer_service
    app.state.avatar_service = avatar_service
    install_error_handlers(app)
    # Dev-only CORS so the Flutter web app (8080), admin console (3001) and website (3002)
    # can call this dev server from a browser.
    if os.environ.get("LENDING_ENV") == "development":
        app.add_middleware(
            CORSMiddleware,
            allow_origins=[
                "http://127.0.0.1:8080",
                "http://localhost:8080",
                "http://127.0.0.1:3001",
                "http://localhost:3001",
                "http://127.0.0.1:3002",
                "http://localhost:3002",
            ],
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )
    # Upload routes refuse oversized bodies before multipart parsing (ADR 0022).
    app.add_middleware(BodyLimitMiddleware, path_prefixes=UPLOAD_PATHS)
    # Compress JSON over ~1 KB: borrowers are mostly on mobile data.
    app.add_middleware(GZipMiddleware, minimum_size=1000)
    # Outermost, so the timing covers everything above and slow requests are logged.
    app.add_middleware(RequestTimingMiddleware)
    app.include_router(quotes_router)
    app.include_router(origination_router)
    app.include_router(my_applications_router)
    app.include_router(origination_staff_router)
    app.include_router(identity_router)
    app.include_router(my_identity_router)
    app.include_router(payment_methods_router)
    app.include_router(identity_reviews_router)
    app.include_router(my_limit_router)
    app.include_router(borrower_limits_router)
    app.include_router(limit_policies_router)
    app.include_router(my_loans_router)
    app.include_router(loans_staff_router)
    app.include_router(servicing_reports_router)
    app.include_router(card_return_router)
    app.include_router(my_notifications_router)
    app.include_router(notifications_staff_router)
    if jobs is not None:
        install_jobs_endpoint(app, jobs)
    app.include_router(my_data_requests_router)
    app.include_router(data_requests_staff_router)
    app.include_router(my_support_router)
    app.include_router(support_staff_router)
    app.include_router(assistant_router)
    if staff_service is not None:
        app.include_router(staff_router)
    if customer_service is not None:
        app.include_router(customers_router)
    if avatar_service is not None:
        app.include_router(my_avatar_router)
        app.include_router(customer_avatar_router)

    @app.get("/health")
    @app.get("/healthz")
    def health() -> dict[str, str]:
        """Liveness: the process answers. Never touches the database."""
        return {"status": "ok"}

    @app.get("/readyz", response_model=None)
    def ready() -> dict[str, str] | JSONResponse:
        """Readiness: the database answers and its schema is at the migrations' head."""
        reason = readiness() if readiness is not None else None
        if reason is None:
            return {"status": "ready"}
        return JSONResponse(
            {"status": "unavailable", "reason": reason},
            status_code=503,
            headers={"Cache-Control": "no-store"},
        )

    return app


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


# Placeholder seed policy: author and approver are system accounts, never real staff.
SEED_POLICY_AUTHOR = Actor("system-seed", frozenset({Role.ADMIN}))
SEED_POLICY_APPROVER = Actor("system-seed-approver", frozenset({Role.ADMIN}))


def seed_limit_policy(credit: CreditService, data: dict[str, Any]) -> bool:
    """Draft and publish the PLACEHOLDER limit policy when no policy exists yet.

    Goes through the normal service with a separate author and approver, so maker-checker holds.
    Skipped once any policy version exists (for example after a restart on PostgreSQL).
    """
    if credit.list_policies(SEED_POLICY_AUTHOR):
        return False
    logger.warning(
        "Seeding the PLACEHOLDER borrowing-limit policy (author system-seed). "
        "Its amounts are drafts that need client approval (ADR 0007)."
    )
    terms = PolicyTermsInput(
        levels=tuple(
            LevelInput(
                int(lv["level"]),
                str(lv["limit"]),
                str(lv["monthly_interest_rate"]),
                str(lv["fee_percent"]),
                str(lv.get("late_fee_percent", "0")),
            )
            for lv in data["levels"]
        ),
        start_level=int(data["start_level"]),
        default_after_days=int(data["default_after_days"]),
        min_amount=str(data["min_amount"]),
    )
    draft = credit.draft_policy(SEED_POLICY_AUTHOR, DraftPolicy("seed-limit-policy-draft", terms))
    credit.publish_policy(
        SEED_POLICY_APPROVER, PublishPolicy("seed-limit-policy-publish", draft.version)
    )
    return True


def _pool_setting(name: str) -> int | None:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return None
    if not raw.isdigit():
        raise RuntimeError(f"{name} must be a whole number, got {raw!r}")
    return int(raw)


def database_engine() -> Engine | None:
    """The shared PostgreSQL engine when `DATABASE_URL` is set (run `alembic upgrade head`).

    `DATABASE_POOL_SIZE` and `DATABASE_MAX_OVERFLOW` cap connections per process (useful behind
    a connection pooler with a client limit, such as Supabase's session pooler).
    """
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        return None
    options: dict[str, Any] = {}
    for env_name, option in (
        ("DATABASE_POOL_SIZE", "pool_size"),
        ("DATABASE_MAX_OVERFLOW", "max_overflow"),
    ):
        value = _pool_setting(env_name)
        if value is not None:
            options[option] = value
    return create_origination_engine(database_url, **options)


@dataclass(frozen=True, slots=True)
class MigrationHistory:
    """The migrations shipped with this code: the head and every older revision."""

    head: str
    older: frozenset[str]


def migration_history() -> MigrationHistory | None:
    """Read from `alembic.ini`'s script directory, or None when the migrations are not shipped."""
    if not ALEMBIC_INI.is_file():
        return None
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    scripts = ScriptDirectory.from_config(Config(str(ALEMBIC_INI)))
    head = scripts.get_current_head()
    if head is None:
        return None
    return MigrationHistory(
        head=head,
        older=frozenset(r.revision for r in scripts.walk_revisions() if r.revision != head),
    )


def alembic_head() -> str | None:
    """The newest migration revision shipped with this code, or None without migrations."""
    history = migration_history()
    return None if history is None else history.head


def database_readiness(
    engine: Engine, history: MigrationHistory | None
) -> Callable[[], str | None]:
    """`/readyz` check: the database answers and is not behind this code's migrations.

    A revision this code does not know is newer (applied by a later release), so a rolled-back
    app version stays ready on an additively migrated schema.
    """

    def check() -> str | None:
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
                if history is None:
                    return None
                if conn.execute(text("SELECT to_regclass('alembic_version')")).scalar() is None:
                    return "migrations_pending"
                current = conn.execute(
                    text("SELECT version_num FROM alembic_version")
                ).scalar_one_or_none()
        except Exception:
            logger.warning("readiness check: database unavailable", exc_info=True)
            return "database_unavailable"
        if current is None or current in history.older:
            return "migrations_pending"
        if current != history.head:
            logger.warning(
                "database is at %s, newer than this code's head %s", current, history.head
            )
        return None

    return check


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
        districts=frozenset(load_config("uganda_districts.json")["districts"]),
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


def kyc_settings(*, selfie_by_default: bool = False) -> KycSettings:
    """`KYC_REQUIRE_SELFIE`; unset means required in production, optional elsewhere (ADR 0022)."""
    default = "true" if selfie_by_default else "false"
    return KycSettings(
        require_selfie=(os.environ.get("KYC_REQUIRE_SELFIE") or default).strip().lower() == "true"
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


KYC_STORAGE_CHOICES = ("filesystem", "postgres")


def kyc_storage(default: str = "filesystem") -> str:
    """`KYC_STORAGE`: `filesystem` (development default) or `postgres` (production default)."""
    raw = os.environ.get("KYC_STORAGE", "").strip().lower() or default
    if raw not in KYC_STORAGE_CHOICES:
        raise RuntimeError(
            f"KYC_STORAGE must be one of {', '.join(KYC_STORAGE_CHOICES)}; got {raw!r}"
        )
    return raw


def kyc_document_store(
    engine: Engine | None = None, *, default: str = "filesystem"
) -> DocumentStore:
    """Encrypted ID images, chosen by `KYC_STORAGE`.

    `filesystem`: on disk under KYC_STORAGE_DIR (default backend/.kyc-store); lost with the
    container's disk. `postgres`: in `identity.document_blobs` (migration 0008); needs
    DATABASE_URL. Either way the store only ever sees Fernet ciphertext.
    """
    storage = kyc_storage(default)
    key = kyc_encryption_key()
    if storage == "postgres":
        if engine is None:
            raise RuntimeError("KYC_STORAGE=postgres needs DATABASE_URL")
        return EncryptedDocumentStore(PostgresDocumentStore(engine), key)
    root = Path(os.environ.get("KYC_STORAGE_DIR") or DEFAULT_KYC_STORAGE_DIR)
    return EncryptedDocumentStore(FilesystemDocumentStore(root), key)


def identity_verifier_from_env() -> IdentityVerifier:
    """The verifier chain: test numbers first (`KYC_TEST_AUTO_APPROVE`), then the
    registry or staff."""
    base = _base_identity_verifier()
    raw = os.environ.get("KYC_TEST_AUTO_APPROVE", "")
    numbers = frozenset(n.strip() for n in raw.split(",") if n.strip())
    if not numbers:
        return base
    bad = [n for n in numbers if not re.fullmatch(r"\+2567\d{8}", n)]
    if bad:
        raise RuntimeError("KYC_TEST_AUTO_APPROVE takes +2567XXXXXXXX numbers only")
    logger.warning(
        "KYC_TEST_AUTO_APPROVE is on for %d test number(s); clear it before launch", len(numbers)
    )
    return AllowlistVerifier(numbers, base)


def _uganda_test_numbers_from_env(env_var: str) -> frozenset[str]:
    raw = os.environ.get(env_var, "")
    numbers = frozenset(n.strip() for n in raw.split(",") if n.strip())
    if not numbers:
        return numbers
    if any(not re.fullmatch(r"\+2567\d{8}", n) for n in numbers):
        raise RuntimeError(f"{env_var} takes +2567XXXXXXXX numbers only")
    logger.warning("%s is on for %d test number(s); clear it before launch", env_var, len(numbers))
    return numbers


def loan_test_numbers_from_env() -> frozenset[str]:
    """`LOAN_TEST_AUTO_APPROVE`: test numbers whose loan applications are approved
    automatically. Testing only; clear it before launch."""
    return _uganda_test_numbers_from_env("LOAN_TEST_AUTO_APPROVE")


def loan_test_payout_numbers_from_env() -> frozenset[str]:
    """`LOAN_TEST_SIMULATE_PAYOUT`: test numbers whose payouts and repayments are simulated
    without auto-approving loan applications. Testing only; clear it before launch."""
    return _uganda_test_numbers_from_env("LOAN_TEST_SIMULATE_PAYOUT")


def credit_bureau_from_env() -> CreditBureau | None:
    """`CREDIT_BUREAU=gnugrid` asks GnuGrid CRB for a score on every loan application
    (ADR 0030; uses the `GNUGRID_*` keys). Anything else, or missing keys: no bureau checks.
    Each score is billed by GnuGrid."""
    choice = os.environ.get("CREDIT_BUREAU", "off").strip() or "off"
    if choice != "gnugrid":
        return None
    settings = gnugrid_settings_from_env()
    if settings is None:
        logger.warning("CREDIT_BUREAU=gnugrid but GnuGrid keys are missing; no credit checks.")
        return None
    return GnuGridCreditScores(
        GnuGridScoreSettings(settings.base_url, settings.client_id, settings.client_secret)
    )


def gnugrid_settings_from_env() -> GnuGridSettings | None:
    """GnuGrid CRB keys (`GNUGRID_BASE_URL`, `GNUGRID_CLIENT_ID`, `GNUGRID_CLIENT_SECRET`)
    or None when any is missing."""
    env = os.environ
    base = env.get("GNUGRID_BASE_URL", "").strip()
    client_id = env.get("GNUGRID_CLIENT_ID", "").strip()
    secret = env.get("GNUGRID_CLIENT_SECRET", "").strip()
    if not (base and client_id and secret):
        return None
    if not base.startswith("https://"):
        raise RuntimeError("GNUGRID_BASE_URL must be an https:// address")
    return GnuGridSettings(base, client_id, secret)


def _base_identity_verifier() -> IdentityVerifier:
    """Who checks submitted identities first (ADR 0011).

    `KYC_AUTO_REVIEW`: `off` (default: staff review everything), `fake` (the fake registry,
    development only), `iotec` (ioTec Verify; needs `IOTEC_VERIFY_CLIENT_ID` and
    `IOTEC_VERIFY_API_KEY`) or `gnugrid` (GnuGrid CRB, ADR 0029; needs `GNUGRID_BASE_URL`,
    `GNUGRID_CLIENT_ID` and `GNUGRID_CLIENT_SECRET`). Both providers bill every check.
    `KYC_AUTO_DECISIONS`: `verify_only` (default: problems go to staff) or `verify_and_reject`
    (a human must approve automatic rejections first). Anything unclear always goes to staff.
    """
    env = os.environ
    source = env.get("KYC_AUTO_REVIEW", "off").strip() or "off"
    mode = ReviewMode(env.get("KYC_AUTO_DECISIONS", "verify_only").strip() or "verify_only")
    if source == "fake":
        return RegistryVerifier(FakeNationalIdRegistry(), mode, name="fake")
    if source == "iotec":
        client_id = env.get("IOTEC_VERIFY_CLIENT_ID", "").strip()
        api_key = env.get("IOTEC_VERIFY_API_KEY", "").strip()
        if client_id and api_key:
            registry = IotecVerifyRegistry(IotecVerifySettings(client_id, api_key))
            return RegistryVerifier(registry, mode, name="iotec")
        logger.warning("KYC_AUTO_REVIEW=iotec but ioTec Verify keys are missing; staff review all.")
    if source == "gnugrid":
        settings = gnugrid_settings_from_env()
        if settings is not None:
            return RegistryVerifier(GnuGridRegistry(settings), mode, name="gnugrid")
        logger.warning("KYC_AUTO_REVIEW=gnugrid but GnuGrid keys are missing; staff review all.")
    return ManualReviewVerifier()


def identity_verification_service(
    uow_factory: Callable[[], IdentityUnitOfWork],
    clock: Clock,
    documents: DocumentStore,
    *,
    selfie_by_default: bool = False,
) -> IdentityVerificationService:
    return IdentityVerificationService(
        uow_factory=uow_factory,
        clock=clock,
        documents=documents,
        images=PillowImageSanitizer(),
        verifier=identity_verifier_from_env(),
        reason_codes=identity_review_codes(),
        settings=kyc_settings(selfie_by_default=selfie_by_default),
    )


def avatar_service(
    uow_factory: Callable[[], IdentityUnitOfWork], clock: Clock, documents: DocumentStore
) -> AvatarService:
    """Borrower profile photos (ADR 0021), stored encrypted beside the ID documents."""
    return AvatarService(
        uow_factory=uow_factory, clock=clock, documents=documents, images=PillowImageSanitizer()
    )


def in_memory_identity_services(
    clock: Clock, email: EmailSender
) -> tuple[
    IdentityService, IdentityVerificationService, StaffService, CustomerService, AvatarService
]:
    """Accounts, identity verification, staff and customer reads and profile photos in memory;
    images under a throwaway key."""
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
        CustomerService(uow_factory=uow_factory, clock=clock),
        avatar_service(uow_factory, clock, documents),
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
DEMO_OFFICER = Actor("demo-officer-1", frozenset({Role.ADMIN}))
_DEMO_PROFILE = ApplicantInput(
    income_source="salary",
    monthly_income="1500000",
    existing_loans="0",
    purpose="Demo application",
    weekly_affordable_repayment="60000",
)


def _demo_id_photo(shade: int = 200) -> bytes:
    """A plain grey 800x600 JPEG standing in for an ID photo. Not a real document.

    Each kind gets its own shade: one identity may not hold the same image twice (ADR 0022).
    """
    out = io.BytesIO()
    Image.new("RGB", (800, 600), (shade, shade, shade)).save(out, format="JPEG")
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
                invite_code=generate_invite_code(),
            )
            account.complete_onboarding(
                full_name="Demo Borrower",
                mobile_money_number="256700000000",
                consents={
                    "privacy_notice": True,
                    "credit_reference_check": True,
                    "accurate_information": True,
                    "identity_verification": True,
                    "marketing": False,
                },
                notice_versions=dict(identity_settings().notice_versions),
                profile=BorrowerProfile.parse(
                    {
                        "nationality": "Ugandan",
                        "district": "Kampala",
                        "address": "Demo Village, Demo Parish",
                        "employment_status": "employed",
                        "occupation": "Demo occupation",
                        "employer": None,
                        "income_source": "salary",
                        "monthly_income": "1000000",
                    }
                ),
                at=clock.now(),
            )
            # Loans are paid only to a proven number (ADR 0022); stands in for the SMS check.
            account.verify_phone("+256700000000", at=clock.now())
            uow.accounts.add(account)
            uow.commit()
    borrower = Actor(str(DEMO_BORROWER_ID), frozenset({Role.BORROWER}))
    status = verification.view(borrower).status
    if status in ("not_started", "in_progress", "rejected"):
        verification.save_details(
            borrower, nin="CMDEMO00000000", card_number="000000000", date_of_birth="1990-01-01"
        )
        verification.upload_document(borrower, kind="id_front", data=_demo_id_photo(200))
        verification.upload_document(borrower, kind="id_back", data=_demo_id_photo(150))
        verification.upload_document(borrower, kind="selfie", data=_demo_id_photo(100))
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


DEMO_ADMIN = Actor("demo-admin", frozenset({Role.ADMIN}))


def seed_demo_limit(credit: CreditService, borrower: Actor) -> None:
    """Raise the fake demo borrower's limit by hand (audited) so every demo amount fits."""
    credit.adjust_limit(
        DEMO_ADMIN,
        AdjustLimit(
            idempotency_key="demo-borrower-limit",
            borrower_id=borrower.id,
            limit="2000000",
            reason="Demo borrower (fake data)",
        ),
    )


def seed_demo_applications(
    make_service: Callable[[Clock], OriginationService],
    clock: Clock,
    borrower: Actor,
    *,
    terms: tuple[str, int],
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
            product_id=terms[0],
            product_version=terms[1],
            amount=amount,
            currency="UGX",
            term=28,
            term_unit="day",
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


def phone_codes_secret(env: Mapping[str, str] | None = None) -> bytes:
    """`PHONE_CODE_SECRET`: signs texted sign-in codes and their phone tokens (ADR 0034)."""
    env = os.environ if env is None else env
    return env.get("PHONE_CODE_SECRET", "").strip().encode()


def _test_codes(raw: str) -> dict[str, str]:
    """`PHONE_TEST_CODES`: "+256700000001=123456,+256700000777=246810". Never real people."""
    pairs = (item.split("=", 1) for item in raw.split(",") if "=" in item)
    return {phone.strip(): code.strip() for phone, code in pairs}


def phone_codes_from_env(
    engine: Engine | None,
    clock: Clock,
    *,
    development: bool,
    env: Mapping[str, str] | None = None,
) -> PhoneCodeService | None:
    """Texted sign-in codes (ADR 0034), on when `PHONE_CODE_SECRET` is set (32+ characters).

    Codes go out by Africa's Talking (`AFRICASTALKING_USERNAME`, `AFRICASTALKING_API_KEY`).
    Development may only use the sandbox; without a provider only `PHONE_TEST_CODES` numbers
    can sign in. `PHONE_CODES_PER_HOUR` caps all texts (default 300).
    """
    env = os.environ if env is None else env
    secret = phone_codes_secret(env)
    if not secret:
        return None
    if len(secret) < 32:
        raise ConfigurationError("PHONE_CODE_SECRET must be at least 32 characters")
    username = env.get("AFRICASTALKING_USERNAME", "").strip()
    api_key = env.get("AFRICASTALKING_API_KEY", "").strip()
    sender: AfricasTalkingSms | None = None
    if username and api_key:
        if (
            development
            and username != "sandbox"
            and os.environ.get("LENDING_ALLOW_LIVE_SMS") != "1"
        ):
            raise ConfigurationError(
                "development may only use the Africa's Talking sandbox "
                "(set LENDING_ALLOW_LIVE_SMS=1 to allow real SMS)"
            )
        sender = AfricasTalkingSms(
            AfricasTalkingSettings(
                username=username,
                api_key=api_key,
            )
        )
    try:
        cap = int(env.get("PHONE_CODES_PER_HOUR", "300"))
    except ValueError:
        raise ConfigurationError("PHONE_CODES_PER_HOUR must be a whole number") from None
    return PhoneCodeService(
        PostgresPhoneCodeStore(engine) if engine is not None else InMemoryPhoneCodeStore(),
        sender,
        clock,
        secret,
        test_codes=_test_codes(env.get("PHONE_TEST_CODES", "")),
        hourly_cap=cap,
    )


def _compose(
    *,
    engine: Engine | None,
    dev_headers: bool,
    seed_fixtures: bool,
    seed_demo: bool,
    kyc_default: str,
    fake_sms: bool = False,
    fake_mobile_money: bool = False,
    fake_notifications: bool = False,
) -> FastAPI:
    """Wire every context to its adapters. Shared by the development and production apps.

    `fake_notifications` lets the notification channels default to (and use) fake senders.
    """
    clock: Clock = SystemClock()

    origination_store: InMemoryOriginationStore | PostgresOriginationStore = (
        PostgresOriginationStore(engine) if engine is not None else InMemoryOriginationStore()
    )
    uow_factory: Callable[[], UnitOfWork] = origination_store.unit_of_work
    identity_store: InMemoryIdentityStore | PostgresIdentityStore = (
        PostgresIdentityStore(engine) if engine is not None else InMemoryIdentityStore()
    )
    identity_uow: Callable[[], IdentityUnitOfWork] = identity_store.unit_of_work
    email = email_sender_from_env()
    firebase_phone = (
        InMemoryPhoneTokenVerifier()
        if fake_sms
        else FirebasePhoneTokenVerifier(os.environ["FIREBASE_PROJECT_ID"].strip())
        if os.environ.get("FIREBASE_PROJECT_ID", "").strip()
        else None
    )
    phone_codes = phone_codes_from_env(engine, clock, development=dev_headers or fake_notifications)
    identity = IdentityService(
        uow_factory=identity_uow,
        clock=clock,
        hasher=Argon2PasswordHasher(),
        email=email,
        settings=identity_settings(),
        google=google_verifier_from_env(),
        phone=(
            firebase_phone
            if phone_codes is None
            else CodeTokenVerifier(phone_codes_secret(), clock, fallback=firebase_phone)
        ),
    )
    documents = kyc_document_store(engine, default=kyc_default)
    # Production (no dev headers) requires a selfie unless KYC_REQUIRE_SELFIE=false.
    verification = identity_verification_service(
        identity_uow, clock, documents, selfie_by_default=not dev_headers
    )
    staff = staff_service(identity_uow, clock, email)
    credit_store: InMemoryCreditStore | PostgresCreditStore = (
        PostgresCreditStore(engine) if engine is not None else InMemoryCreditStore()
    )
    credit = credit_service(credit_store.unit_of_work, clock, verification)
    if seed_fixtures:
        # Development placeholder only; NOT an approved limit policy (ADR 0007).
        seed_limit_policy(credit, load_config("dev-seed-limit-policy.json"))
    sessions = SessionAuthenticator(identity)
    authenticator: Authenticator = sessions
    if dev_headers:
        # Borrowers and staff sign in with accounts (bearer sessions); a bearer token always
        # wins. Without one, development headers may still claim staff roles (scripts and
        # tests), but never `borrower`.
        authenticator = CompositeAuthenticator(
            sessions,
            DevHeaderAuthenticator(allowed_roles=frozenset(Role) - {Role.BORROWER}),
        )
    settings = OriginationSettings.from_dict(load_config("origination.json"))
    # DRAFT catalogue: needs client approval before real use (see the file).
    reason_codes = ReasonCodeCatalog.from_dict(load_config("reason-codes.json"))

    open_loans = ServicingOpenLoans()

    def make_service(service_clock: Clock, *, one_at_a_time: bool = True) -> OriginationService:
        return OriginationService(
            uow_factory=uow_factory,
            catalog=LevelTermsCatalog(credit),
            clock=service_clock,
            settings=settings,
            reason_codes=reason_codes,
            identities=AccountIdentityDirectory(verification),
            limits=CreditLimitDirectory(credit),
            open_loans=open_loans,
            one_loan_at_a_time=one_at_a_time,
            test_auto_approve=loan_test_numbers_from_env(),
        )

    if seed_demo:
        borrower = seed_demo_borrower(identity_uow, verification, clock)
        seed_demo_limit(credit, borrower)
        # The demo puts one application in every status for one borrower, which the
        # one-loan-at-a-time rule would refuse, so only the seeding service skips it.
        demo_terms = credit.loan_terms(borrower.id)
        if demo_terms is not None:
            seed_demo_applications(
                lambda c: make_service(c, one_at_a_time=False),
                clock,
                borrower,
                terms=(demo_terms.terms_id, demo_terms.policy_version),
            )
        OfferExpiryJob(uow_factory=uow_factory).expire_due_offers(clock.now())

    origination = make_service(clock)
    servicing_store: InMemoryServicingStore | PostgresServicingStore = (
        PostgresServicingStore(engine) if engine is not None else InMemoryServicingStore()
    )
    servicing_uow: Callable[[], ServicingUnitOfWork] = servicing_store.unit_of_work
    base_money, payouts_enabled = mobile_money_from_env(fake_mobile_money)
    money: MobileMoney = base_money
    cards = card_checkout_from_env(fake_mobile_money)
    test_numbers = loan_test_numbers_from_env() | loan_test_payout_numbers_from_env()
    if test_numbers:
        # Test accounts are paid out and collected by a provider that always succeeds.
        money = TestNumberMobileMoney(base_money, test_numbers)
        logger.warning(
            "Payouts to %d test number(s) are simulated; no money moves", len(test_numbers)
        )
    servicing = ServicingService(
        uow_factory=servicing_uow,
        clock=clock,
        offers=OriginationAcceptedOffers(origination),
        numbers=SignInPayoutNumbers(verification),
        money=money,
        outcomes=CreditLoanOutcomes(credit),
        payouts_enabled=payouts_enabled,
        cards=cards,
        test_numbers=test_numbers,
        # ADR 0028: prompt borrowers for missed weekly payments. Off unless set to 1.
        auto_collect=os.environ.get("LENDING_AUTO_COLLECT", "").strip() == "1",
        late_fees=LevelLateFees(credit),
    )
    open_loans.servicing = servicing
    if isinstance(base_money, FakeMobileMoney) and payouts_enabled:
        logger.warning("Mobile money is FAKE: loans are marked paid out, but no money moves.")
    elif isinstance(base_money, FlutterwaveMobileMoney):
        logger.warning(
            "Mobile money is Flutterwave; payouts %s.", "on" if payouts_enabled else "held"
        )
    elif isinstance(base_money, IotecMobileMoney):
        logger.warning(
            "Mobile money is ioTec Pay; payouts %s.", "on" if payouts_enabled else "held"
        )

    privacy_uow: Callable[[], PrivacyUnitOfWork] = (
        PostgresPrivacyStore(engine).unit_of_work
        if engine is not None
        else InMemoryPrivacyStore().unit_of_work
    )
    data_rights = DataRightsService(uow_factory=privacy_uow, clock=clock)
    support_store: InMemorySupportStore | PostgresSupportStore = (
        PostgresSupportStore(engine) if engine is not None else InMemorySupportStore()
    )

    notifications = notifications_context(
        store=(
            PostgresNotificationStore(engine) if engine is not None else InMemoryNotificationStore()
        ),
        feeds={
            "origination": origination_store.outbox_feed(),
            "servicing": servicing_store.outbox_feed(),
            "credit": credit_store.outbox_feed(),
            "identity": identity_store.outbox_feed(),
            "support": support_store.outbox_feed(),
        },
        senders=notification_senders_from_env(fake_notifications),
        clock=clock,
        contacts=IdentityBorrowerContacts(verification),
        due=ServicingDueLoans(servicing),
        offers=OriginationExpiringOffers(origination),
        signups=IdentityUnfinishedSignups(verification),
    )
    credit_checks = CreditCheckService(
        uow_factory=uow_factory,
        bureau=credit_bureau_from_env(),
        store=PostgresCreditCheckStore(engine)
        if engine is not None
        else InMemoryCreditCheckStore(),
        clock=clock,
    )
    jobs = JobRunner(
        clock=clock,
        offer_expiry=OfferExpiryJob(uow_factory=uow_factory),
        servicing=servicing,
        notifications=notifications,
        origination=origination,
        credit_checks=credit_checks,
    )
    support_service = SupportService(uow_factory=support_store.unit_of_work, clock=clock)
    knowledge_base = MarkdownKnowledgeBase.load_from_dir(config_dir() / "knowledge")
    app = create_app(
        origination_service=origination,
        authenticator=authenticator,
        identity_service=identity,
        identity_verification_service=verification,
        staff_service=staff,
        customer_service=CustomerService(uow_factory=identity_uow, clock=clock),
        avatar_service=avatar_service(identity_uow, clock, documents),
        credit_service=credit,
        servicing_service=servicing,
        follow_up_service=FollowUpService(
            uow_factory=servicing_uow,
            store=PostgresFollowUpStore(engine) if engine is not None else InMemoryFollowUpStore(),
            clock=clock,
        ),
        notification_service=notifications.service,
        jobs=jobs,
        data_rights_service=data_rights,
        support_service=support_service,
        assistant_service=AssistantService(
            store=(
                PostgresConversationStore(engine)
                if engine is not None
                else InMemoryConversationStore()
            ),
            knowledge=knowledge_base,
            llm=build_assistant_llm_from_env(),
            clock=clock.now,
            toolbox_factory=_LendingAssistantToolboxFactory(
                servicing=servicing,
                credit=credit,
                origination=origination,
                verification=verification,
                support=support_service,
                knowledge=knowledge_base,
            ),
        ),
        readiness=None if engine is None else database_readiness(engine, migration_history()),
        phone_code_service=phone_codes,
    )
    app.state.jobs = jobs
    app.state.card_checkout = cards
    app.state.credit_check_service = credit_checks
    return app


def _fmt_money(amount: str | None, currency: str = "UGX") -> str | None:
    if amount is None:
        return None
    try:
        dec = Decimal(amount).quantize(Decimal("1"))
    except Exception:
        return f"{currency} {amount}"
    return f"{currency} {dec:,}"


def _fmt_date(raw: str | None) -> str | None:
    if not raw:
        return None
    try:
        if "T" in raw:
            dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            return f"{dt.day} {dt.strftime('%b %Y, %H:%M')} UTC"
        d = date.fromisoformat(raw)
        return f"{d.day} {d.strftime('%b %Y')}"
    except ValueError:
        return raw


def _short_ref(prefix: str, item_id: str) -> str:
    compact = item_id.replace("-", "")[:8].upper()
    return f"{prefix}-{compact}"


class _LendingBorrowerToolbox(BorrowerAssistantToolbox):
    """Borrower-scoped, PII-safe tool implementation wired to live lending services."""

    def __init__(
        self,
        *,
        actor: Actor,
        conversation_id: str,
        servicing: ServicingService,
        credit: CreditService,
        origination: OriginationService,
        verification: IdentityVerificationService,
        support: SupportService,
        knowledge: KnowledgeBase,
    ) -> None:
        self._actor = actor
        self._conversation_id = conversation_id
        self._servicing = servicing
        self._credit = credit
        self._origination = origination
        self._verification = verification
        self._support = support
        self._knowledge = knowledge
        self._ticket_seq = 0

    def get_my_loans(self) -> dict[str, Any]:
        loans = self._servicing.my_loans(self._actor)
        return {
            "count": len(loans),
            "loans": [
                {
                    "short_ref": _short_ref("LN", loan.id),
                    "status": loan.status,
                    "currency": loan.currency,
                    "principal": loan.principal,
                    "principal_formatted": _fmt_money(loan.principal, loan.currency),
                    "total_repayable": loan.total_repayable,
                    "total_repayable_formatted": _fmt_money(loan.total_repayable, loan.currency),
                    "paid": loan.paid,
                    "paid_formatted": _fmt_money(loan.paid, loan.currency),
                    "balance": loan.balance,
                    "balance_formatted": _fmt_money(loan.balance, loan.currency),
                    "payout_status": loan.payout_status,
                    "next_due_date": loan.next_due_date,
                    "next_due_date_formatted": _fmt_date(loan.next_due_date),
                    "next_due_amount": loan.next_due_amount,
                    "next_due_amount_formatted": _fmt_money(loan.next_due_amount, loan.currency),
                    "days_overdue": loan.days_overdue,
                    "amount_overdue_formatted": _fmt_money(loan.amount_overdue, loan.currency),
                }
                for loan in loans[:10]
            ],
        }

    def get_my_repayment_breakdown(self) -> dict[str, Any]:
        loans = self._servicing.my_loans(self._actor)
        active = next((loan for loan in loans if loan.status == "active"), None)
        if active is None:
            return {"has_active_loan": False, "instalments": []}
        return {
            "has_active_loan": True,
            "short_ref": _short_ref("LN", active.id),
            "status": active.status,
            "currency": active.currency,
            "principal_formatted": _fmt_money(active.principal, active.currency),
            "total_repayable": active.total_repayable,
            "total_repayable_formatted": _fmt_money(active.total_repayable, active.currency),
            "paid": active.paid,
            "paid_formatted": _fmt_money(active.paid, active.currency),
            "balance": active.balance,
            "balance_formatted": _fmt_money(active.balance, active.currency),
            "late_fees_formatted": _fmt_money(active.late_fees, active.currency),
            "late_fee_percent": active.late_fee_percent,
            "next_due_date": active.next_due_date,
            "next_due_date_formatted": _fmt_date(active.next_due_date),
            "next_due_amount": active.next_due_amount,
            "next_due_amount_formatted": _fmt_money(active.next_due_amount, active.currency),
            "days_overdue": active.days_overdue,
            "amount_overdue": active.amount_overdue,
            "amount_overdue_formatted": _fmt_money(active.amount_overdue, active.currency),
            "instalments": [
                {
                    "number": inst.number,
                    "due_date": inst.due_date,
                    "due_date_formatted": _fmt_date(inst.due_date),
                    "amount": inst.amount,
                    "amount_formatted": _fmt_money(inst.amount, active.currency),
                    "status": inst.status,
                }
                for inst in active.instalments
            ],
        }

    def get_my_borrowing_limit(self) -> dict[str, Any]:
        try:
            view = self._credit.my_limit(self._actor)
        except NoLimitPolicy:
            return {"status": "unavailable", "message": "Borrowing levels are not published yet."}
        terms_info: dict[str, Any] = {}
        try:
            terms = self._credit.my_loan_terms(self._actor)
            terms_info = {
                "monthly_interest_rate_percent": terms.monthly_interest_rate,
                "fee_percent": terms.fee_percent,
                "late_fee_percent": terms.late_fee_percent,
                "allowed_weeks": list(terms.weeks),
            }
        except NoLimitPolicy:
            pass
        return {
            "currency": view.currency,
            "level": view.level,
            "status": view.status,
            "limit": view.limit,
            "limit_formatted": _fmt_money(view.limit, view.currency),
            "next_limit": view.next_limit,
            "next_limit_formatted": _fmt_money(view.next_limit, view.currency),
            "how_to_increase": view.how_to_increase,
            **terms_info,
        }

    def get_my_applications(self) -> dict[str, Any]:
        page = self._origination.list_mine(self._actor, cursor=None, limit=10)
        items: list[dict[str, Any]] = []
        for app in page.items:
            offer_data: dict[str, Any] | None = None
            if app.offer is not None:
                quote = app.offer.quote
                offer_data = {
                    "expires_at": app.offer.expires_at,
                    "expires_at_formatted": _fmt_date(app.offer.expires_at),
                    "principal_formatted": _fmt_money(quote.principal, quote.currency),
                    "total_repayable_formatted": _fmt_money(quote.total_repayable, quote.currency),
                    "instalments": [
                        {
                            "number": inst.number,
                            "due_date": inst.due_date,
                            "due_date_formatted": _fmt_date(inst.due_date),
                            "amount": inst.amount,
                            "amount_formatted": _fmt_money(inst.amount, quote.currency),
                        }
                        for inst in quote.instalments
                    ],
                }
            items.append(
                {
                    "short_ref": _short_ref("APP", app.id),
                    "status": app.status,
                    "amount": app.amount,
                    "amount_formatted": _fmt_money(app.amount, app.currency),
                    "term": app.term,
                    "term_unit": app.term_unit,
                    "submitted_at_formatted": _fmt_date(app.submitted_at),
                    "offer": offer_data,
                }
            )
        return {"count": len(items), "applications": items}

    def get_my_account_overview(self) -> dict[str, Any]:
        identity_view = self._verification.view(self._actor)
        tickets = self._support.my_tickets(self._actor).items
        open_tickets = [t for t in tickets if t.status == "open"]
        return {
            "identity_status": identity_view.status,
            "submitted_at_formatted": _fmt_date(identity_view.submitted_at),
            "decided_at_formatted": _fmt_date(identity_view.decided_at),
            "rejection_reason": identity_view.rejection_reason,
            "open_tickets_count": len(open_tickets),
            "recent_tickets": [
                {"reference": t.reference, "status": t.status, "subject": t.subject}
                for t in tickets[:3]
            ],
        }

    def search_help_articles(self, query: str) -> list[dict[str, str]]:
        return [
            {"slug": a.slug, "title": a.title, "body": a.body[:1200]}
            for a in self._knowledge.search(query, limit=3)
        ]

    def create_support_ticket(self, category: str, subject: str, message: str) -> dict[str, str]:
        self._ticket_seq += 1
        key = f"assistant:{self._conversation_id}:{self._ticket_seq}"
        created = self._support.open_ticket(
            self._actor,
            category=category,
            subject=subject,
            message=message,
            idempotency_key=key,
        )
        return {"ticket_id": created.id, "reference": created.reference, "status": created.status}


class _LendingAssistantToolboxFactory(BorrowerToolboxFactory):
    def __init__(
        self,
        *,
        servicing: ServicingService,
        credit: CreditService,
        origination: OriginationService,
        verification: IdentityVerificationService,
        support: SupportService,
        knowledge: KnowledgeBase,
    ) -> None:
        self._servicing = servicing
        self._credit = credit
        self._origination = origination
        self._verification = verification
        self._support = support
        self._knowledge = knowledge

    def for_borrower(self, actor: Actor, *, conversation_id: str) -> BorrowerAssistantToolbox:
        return _LendingBorrowerToolbox(
            actor=actor,
            conversation_id=conversation_id,
            servicing=self._servicing,
            credit=self._credit,
            origination=self._origination,
            verification=self._verification,
            support=self._support,
            knowledge=self._knowledge,
        )


def create_dev_app() -> FastAPI:
    """Development app. Run: `uvicorn lending.main:create_dev_app --factory`.

    Borrowers and staff sign in with accounts (bearer sessions). Create the first admin with
    `python -m lending.main create-staff` (see backend/README.md). Development headers still
    work for operational staff roles, but never for `borrower` or `admin`.

    Stores applications, accounts, levels and limits in PostgreSQL when `DATABASE_URL`
    is set (run `alembic upgrade head` first), otherwise in memory, which is lost on restart.
    Placeholder levels and prices (`config/dev-seed-limit-policy.json`) are seeded when none exist.
    Notifications use fake push/SMS/email unless `NOTIFY_*` says otherwise (ADR 0012);
    `LENDING_JOBS_LOOP=1` also runs the scheduled jobs every `LENDING_JOBS_INTERVAL` seconds
    (default 60) on a background thread.
    `LENDING_SEED_DEMO=1` adds a fake demo borrower with a verified identity and one demo
    application in each status; it never creates staff accounts or any account with a known
    password. ID images are encrypted with `KYC_ENCRYPTION_KEY` (ephemeral, with a warning,
    when unset) and stored by `KYC_STORAGE` (default `filesystem`, under `KYC_STORAGE_DIR`,
    default `backend/.kyc-store`).
    Refuses to start unless `LENDING_ENV=development`, because `DevHeaderAuthenticator` lets
    any caller claim any identity.
    """
    if os.environ.get("LENDING_ENV") != "development":
        raise RuntimeError("create_dev_app requires LENDING_ENV=development")
    app = _compose(
        engine=database_engine(),
        dev_headers=True,
        seed_fixtures=True,
        seed_demo=os.environ.get("LENDING_SEED_DEMO") == "1",
        kyc_default="filesystem",
        fake_sms=os.environ.get("LENDING_FAKE_SMS") == "1",
        fake_mobile_money=True,
        fake_notifications=True,
    )
    if isinstance(app.state.card_checkout, FakeCardCheckout):
        install_dev_card_checkout(app, app.state.card_checkout)
    if os.environ.get("LENDING_JOBS_LOOP") == "1":
        interval = float(os.environ.get("LENDING_JOBS_INTERVAL") or "60")
        stop = start_jobs_loop(app.state.jobs, interval)
        app.state.jobs_stop = stop  # a daemon thread: it ends with the process
        logger.warning("Scheduled jobs run every %s seconds in this process.", interval)
    return app


class ConfigurationError(RuntimeError):
    """The production app's configuration is missing or invalid; it refuses to start."""


# Required by the production app. Values come from the hosting platform's secret store.
PRODUCTION_REQUIRED_ENV = (
    "DATABASE_URL",
    "KYC_ENCRYPTION_KEY",
    "BORROWER_PORTAL_URL",
    "ADMIN_PORTAL_URL",
    "SMTP_USER",
    "SMTP_PASSWORD",
)


def _is_http_url(value: str) -> bool:
    from urllib.parse import urlsplit

    parts = urlsplit(value)
    return parts.scheme in ("http", "https") and bool(parts.netloc)


def check_production_settings() -> None:
    """Fail closed: every required setting is present and well formed, or startup stops.

    Lists every problem at once, naming variables but never printing their values.
    """
    env = os.environ
    problems = [
        f"{name} is not set" for name in PRODUCTION_REQUIRED_ENV if not env.get(name, "").strip()
    ]
    if env.get("LENDING_ENV", "").strip() == "development":
        problems.append("LENDING_ENV=development is for create_dev_app only")
    if env.get("LENDING_FAKE_SMS", "").strip():
        problems.append("LENDING_FAKE_SMS is for create_dev_app only")
    if env.get("KYC_AUTO_REVIEW", "").strip() == "fake":
        problems.append("KYC_AUTO_REVIEW=fake is for create_dev_app only")
    if env.get("LENDING_FAKE_MOBILE_MONEY", "").strip():
        problems.append("LENDING_FAKE_MOBILE_MONEY is for create_dev_app only")
    for name, choices in NOTIFY_CHOICES.items():
        value = env.get(name, "").strip().lower()
        if value == "fake":
            problems.append(f"{name}=fake is for create_dev_app only")
        elif value and value not in choices:
            problems.append(f"{name} must be one of {', '.join(choices)}")
    if env.get("NOTIFY_PUSH", "").strip().lower() == "fcm" and not _fcm_configured():
        problems.append(
            "NOTIFY_PUSH=fcm needs FCM_SERVICE_ACCOUNT_JSON or FCM_SERVICE_ACCOUNT_FILE"
        )
    database_url = env.get("DATABASE_URL", "").strip()
    if database_url and not database_url.startswith(("postgresql://", "postgresql+psycopg://")):
        problems.append("DATABASE_URL must be a postgresql:// or postgresql+psycopg:// URL")
    for name in ("BORROWER_PORTAL_URL", "ADMIN_PORTAL_URL", "PUBLIC_API_URL"):
        value = env.get(name, "").strip()
        if value and not _is_http_url(value):
            problems.append(f"{name} must be an absolute http(s) URL")
    checks: tuple[Callable[[], object], ...] = (
        kyc_encryption_key if env.get("KYC_ENCRYPTION_KEY", "").strip() else lambda: None,
        interest_cap_monthly,
        lambda: _pool_setting("DATABASE_POOL_SIZE"),
        lambda: _pool_setting("DATABASE_MAX_OVERFLOW"),
    )
    for check in checks:
        try:
            check()
        except RuntimeError as error:
            problems.append(str(error))
    try:
        storage: str | None = kyc_storage("postgres")
    except RuntimeError as error:
        problems.append(str(error))
        storage = None
    if storage == "filesystem" and not env.get("KYC_STORAGE_DIR", "").strip():
        problems.append("KYC_STORAGE=filesystem needs KYC_STORAGE_DIR on a persistent volume")
    if problems:
        raise ConfigurationError(
            "refusing to start: production configuration is incomplete:\n  - "
            + "\n  - ".join(problems)
        )


def create_production_app() -> FastAPI:
    """Production app. Run: `uvicorn lending.main:create_production_app --factory`.

    Accounts, sessions, applications, levels, limits and ID images live in PostgreSQL
    (`DATABASE_URL`; run `python -m lending.main migrate` first, never on start). Seed the
    placeholder levels with `python -m lending.main seed-placeholder-levels`. No development
    headers: only
    bearer sessions authenticate. Nothing is seeded unless `LENDING_SEED_DEMO=1`, which adds the
    placeholder levels and prices and the fake demo borrower (for a demo
    environment only). ID images default to `KYC_STORAGE=postgres`. Missing or invalid settings
    stop startup with one message listing every problem (`check_production_settings`).
    """
    check_production_settings()
    engine = database_engine()
    if engine is None:  # pragma: no cover - check_production_settings requires DATABASE_URL
        raise ConfigurationError("DATABASE_URL is not set")
    seed_demo = os.environ.get("LENDING_SEED_DEMO") == "1"
    if seed_demo:
        logger.warning(
            "LENDING_SEED_DEMO=1: seeding PLACEHOLDER levels and prices and a fake demo "
            "borrower. Never enable this for real borrowers."
        )
    return _compose(
        engine=engine,
        dev_headers=False,
        seed_fixtures=seed_demo,
        seed_demo=seed_demo,
        kyc_default="postgres",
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


def migrate_command(out: Any = None) -> int:
    """`migrate`: `alembic upgrade head` against DATABASE_URL. Never run on app start."""
    out = sys.stdout if out is None else out
    if not os.environ.get("DATABASE_URL", "").strip():
        print("error: set DATABASE_URL to run migrations", file=sys.stderr)
        return 2
    from alembic import command
    from alembic.config import Config

    command.upgrade(Config(str(ALEMBIC_INI)), "head")
    print(f"database migrated to {alembic_head()}", file=out)
    return 0


PLACEHOLDER_WARNING = (
    "WARNING: this is a PLACEHOLDER level policy with PLACEHOLDER prices "
    "(author system-seed, approver system-seed-approver). It is NOT approved lending "
    "policy: replace it with client-approved levels and prices in the staff console before "
    "real borrowers apply (docs/client-questions.md)."
)


def seed_placeholder_command(out: Any = None) -> int:
    """`seed-placeholder-levels`: idempotent; publishes the levels only when none exist yet."""
    out = sys.stdout if out is None else out
    engine = database_engine()
    if engine is None:
        print(
            "error: set DATABASE_URL; the placeholder levels are seeded into PostgreSQL",
            file=sys.stderr,
        )
        return 2
    try:
        clock = SystemClock()
        print(PLACEHOLDER_WARNING, file=out)
        identity_uow = PostgresIdentityStore(engine).unit_of_work
        verification = identity_verification_service(
            identity_uow, clock, EncryptedDocumentStore(InMemoryDocumentStore(), generate_key())
        )
        credit = credit_service(PostgresCreditStore(engine).unit_of_work, clock, verification)
        policy = seed_limit_policy(credit, load_config("dev-seed-limit-policy.json"))
    finally:
        engine.dispose()
    print(
        "levels: " + ("placeholder published" if policy else "unchanged (levels already exist)"),
        file=out,
    )
    return 0


def _cli_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m lending.main")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("expire-offers", help="expire approved offers past their deadline")
    commands.add_parser(
        "migrate", help="apply database migrations up to head (DATABASE_URL); run before deploys"
    )
    commands.add_parser(
        "seed-placeholder-levels",
        help="publish the PLACEHOLDER levels and prices if missing (not lending policy)",
    )
    staff = commands.add_parser(
        "create-staff",
        help="invite a staff member (the first admin, or emergencies) and print the link",
    )
    staff.add_argument("--email", required=True)
    staff.add_argument("--name", required=True, help="full name, 2 to 100 characters")
    staff.add_argument(
        "--roles", required=True, help="comma-separated staff roles, admin or auditor"
    )
    return parser


def cli(argv: Sequence[str] | None = None) -> int:
    """Operational commands. Run: `python -m lending.main migrate`,
    `python -m lending.main seed-placeholder-levels`,
    `python -m lending.main expire-offers` or
    `python -m lending.main create-staff --email E --name N --roles r1,r2`.

    Lives in the composition root because it wires adapters (ADR 0001 allows that only here).
    """
    args = list(sys.argv[1:] if argv is None else argv)
    try:
        parsed = _cli_parser().parse_args(args)
    except SystemExit as exit_:
        return 2 if exit_.code not in (0, None) else 0
    if parsed.command == "migrate":
        return migrate_command()
    if parsed.command == "seed-placeholder-levels":
        return seed_placeholder_command()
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
