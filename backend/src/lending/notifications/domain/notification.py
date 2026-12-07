"""Borrower notifications: what each kind says, where it links and which channels carry it.

ADR 0012. Wording is plain and respectful and never shames: a missed repayment is a reminder
and an offer of help, never a warning. Amounts read "UGX 95,000"; dates read "01 Dec 2026".

Channels:
- inbox: every notification, always (it is the notification itself).
- push: every kind, unless the borrower turned push off.
- sms: money movement (`TRANSACTIONAL_SMS`), the repayment-day and overdue reminders and the
  identity decision. Money movement SMS is sent even when the borrower turned SMS off: it is a
  transactional record of money that moved (or failed to), which a borrower must not be able to
  miss. Every other SMS respects the toggle.
- email: when the borrower has an email address and has not turned email off.
- marketing kinds go out on push, SMS or email only with marketing consent; the inbox still
  shows them.
"""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from enum import StrEnum

from lending.shared.domain.model import DomainError, require_utc


class InvalidNotification(DomainError):
    pass


class NotificationKind(StrEnum):
    IDENTITY_SUBMITTED = "identity_submitted"
    IDENTITY_VERIFIED = "identity_verified"
    IDENTITY_REJECTED = "identity_rejected"
    APPLICATION_RECEIVED = "application_received"
    LOAN_APPROVED = "loan_approved"
    APPLICATION_REJECTED = "application_rejected"
    OFFER_EXPIRING = "offer_expiring"
    MONEY_SENT = "money_sent"
    PAYOUT_FAILED = "payout_failed"
    REPAYMENT_DUE_3D = "repayment_due_3d"
    REPAYMENT_DUE_TODAY = "repayment_due_today"
    REPAYMENT_OVERDUE = "repayment_overdue"
    REPAYMENT_RECEIVED = "repayment_received"
    LOAN_REPAID = "loan_repaid"
    LIMIT_INCREASED = "limit_increased"
    REFERRAL_JOINED = "referral_joined"
    SUPPORT_REPLY = "support_reply"
    FINISH_SIGNUP = "finish_signup"


class Channel(StrEnum):
    PUSH = "push"
    SMS = "sms"
    EMAIL = "email"


# A message a staff member typed to one borrower (Support > Send message). Not a
# NotificationKind: no event triggers it and it does not go to the in-app inbox.
STAFF_MESSAGE_KIND = "staff_message"
STAFF_SMS_MAX = 459  # three SMS segments
STAFF_PUSH_TITLE_MAX = 65
STAFF_PUSH_BODY_MAX = 240


@dataclass(frozen=True, slots=True)
class StaffMessage:
    title: str  # empty for SMS
    body: str

    @property
    def detail(self) -> str:
        """How the message is kept in the delivery log: "title\nbody", or the SMS body."""
        return f"{self.title}\n{self.body}" if self.title else self.body


def staff_message(channel: Channel, title: str, text: str) -> StaffMessage | None:
    """The trimmed message to send, or None when it does not fit the channel."""
    body = text.strip()
    if channel is Channel.SMS:
        return StaffMessage("", body) if 0 < len(body) <= STAFF_SMS_MAX else None
    heading = " ".join(title.split())
    if 0 < len(heading) <= STAFF_PUSH_TITLE_MAX and 0 < len(body) <= STAFF_PUSH_BODY_MAX:
        return StaffMessage(heading, body)
    return None


K = NotificationKind

# Money that moved, or failed to: sent by SMS even when the borrower turned SMS off.
TRANSACTIONAL_SMS = frozenset({K.MONEY_SENT, K.PAYOUT_FAILED, K.REPAYMENT_RECEIVED, K.LOAN_REPAID})
SMS_KINDS = TRANSACTIONAL_SMS | frozenset(
    {K.REPAYMENT_DUE_TODAY, K.REPAYMENT_OVERDUE, K.IDENTITY_VERIFIED, K.IDENTITY_REJECTED}
)
# Promotional: outside the inbox only with marketing consent.
MARKETING_KINDS = frozenset({K.LIMIT_INCREASED, K.REFERRAL_JOINED})
OVERDUE_DAYS = (1, 3, 7)
# Days after sign-up on which a borrower who has not sent their ID is reminded (push + inbox).
SIGNUP_REMINDER_DAYS = (1, 3, 7)

_MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
_NAMESPACE = uuid.UUID("6f3a1c52-9a0e-4d8e-9a43-2b8f0d7c0b12")


def format_amount(amount: str, currency: str) -> str:
    """ "95000", "UGX" -> "UGX 95,000"; currencies with cents keep two decimals."""
    try:
        value = Decimal(amount)
    except InvalidOperation:
        return f"{currency} {amount}"
    if currency == "UGX":
        return f"{currency} {value.quantize(Decimal(1)):,}"
    return f"{currency} {value.quantize(Decimal('0.01')):,}"


def format_day(value: str) -> str:
    """An ISO date or timestamp -> "01 Dec 2026"."""
    try:
        day = datetime.fromisoformat(value).date() if "T" in value else date.fromisoformat(value)
    except ValueError:
        return value
    return f"{day.day:02d} {_MONTHS[day.month - 1]} {day.year}"


@dataclass(frozen=True, slots=True)
class Message:
    title: str
    body: str
    route: str


def _money(params: Mapping[str, str], name: str = "amount") -> str:
    return format_amount(params.get(name, "0"), params.get("currency", "UGX"))


def _overdue(params: Mapping[str, str]) -> tuple[str, str]:
    amount, due = _money(params), format_day(params.get("due_date", ""))
    days = params.get("days_overdue", "1")
    if days == "7":
        return (
            "We are here to help",
            f"Your repayment of {amount} from {due} is still open. If something has made "
            "paying hard, please contact us and we will work out a plan together.",
        )
    if days == "3":
        return (
            "A friendly reminder",
            f"Your repayment of {amount} was due on {due}. Please pay when you can, or "
            "contact us if you need help.",
        )
    return (
        "Repayment reminder",
        f"Your repayment of {amount} was due on {due}. If you have already paid, thank you. "
        "If not, you can pay in the app.",
    )


def _finish_signup(days: str, name: str) -> tuple[str, str]:
    """Warm, short, about what the borrower gets; never promises a loan or an amount."""
    if days == "7":
        return (
            f"{name}, still need some money? 💰" if name else "Still need some money? 💰",
            "Your LendWise account is almost ready. Finish your ID check today and you can "
            "apply in minutes. Stuck? Tap Help and we will guide you.",
        )
    if days == "3":
        return (
            "Only 3 minutes left ⏱️",
            "Snap your National ID and a quick selfie, and we will check them for you. Then "
            "you can see what you can borrow.",
        )
    return (
        f"Hi {name} 👋 you're almost there" if name else "You're almost there 👋",
        "One last step: add your National ID so we know it's you. Then you can apply for "
        "your first loan, straight to your mobile money.",
    )


def render(kind: NotificationKind, params: Mapping[str, str]) -> Message:
    """The English title, body and app route for one notification."""
    loan = f"/loans/{params.get('loan_id', '')}"
    application = f"/applications/{params.get('application_id', '')}"
    match kind:
        case K.IDENTITY_SUBMITTED:
            return Message(
                "We have your details",
                "Thank you for finishing sign-up. We are checking your ID now and will let you "
                "know as soon as it is done.",
                "/dashboard/credit",
            )
        case K.IDENTITY_VERIFIED:
            return Message(
                "Your identity is confirmed",
                "Thank you. We have confirmed your identity, so you can now apply for a loan.",
                "/dashboard/credit",
            )
        case K.IDENTITY_REJECTED:
            reason = params.get("reason", "").strip()
            body = (
                f"We could not confirm your identity yet. {reason} You can update your "
                "details and try again."
                if reason
                else "We could not confirm your identity yet. Please check your ID details "
                "and photos, then submit them again."
            )
            return Message("Please check your ID details", body, "/kyc/documents")
        case K.APPLICATION_RECEIVED:
            return Message(
                "We received your application",
                f"Thank you. We received your application for {_money(params)} and will "
                "review it soon.",
                application,
            )
        case K.LOAN_APPROVED:
            return Message(
                "Your loan offer is ready",
                f"Your application for {_money(params)} is approved. Please review the offer "
                f"and accept it before {format_day(params.get('expires_at', ''))}.",
                application,
            )
        case K.APPLICATION_REJECTED:
            return Message(
                "An update on your application",
                "We are not able to offer you a loan this time. You can see more in the app.",
                application,
            )
        case K.OFFER_EXPIRING:
            return Message(
                "Your loan offer expires soon",
                f"Your offer of {_money(params)} is open until "
                f"{format_day(params.get('expires_at', ''))}. Accept it before then if you "
                "still need it.",
                application,
            )
        case K.MONEY_SENT:
            return Message(
                "Money sent",
                f"We sent {_money(params)} to your mobile money number.",
                loan,
            )
        case K.PAYOUT_FAILED:
            return Message(
                "Your money is delayed",
                "We could not send your loan to your mobile money number. Our team is looking "
                "into it; you do not need to do anything.",
                loan,
            )
        case K.REPAYMENT_DUE_3D:
            return Message(
                "Repayment coming up",
                f"Your repayment of {_money(params)} is due on "
                f"{format_day(params.get('due_date', ''))}.",
                loan,
            )
        case K.REPAYMENT_DUE_TODAY:
            return Message(
                "Repayment due today",
                f"Your repayment of {_money(params)} is due today, "
                f"{format_day(params.get('due_date', ''))}. You can pay in the app.",
                loan,
            )
        case K.REPAYMENT_OVERDUE:
            title, body = _overdue(params)
            return Message(title, body, loan)
        case K.REPAYMENT_RECEIVED:
            return Message(
                "Payment received",
                f"Thank you. We received {_money(params)}. Your balance is now "
                f"{_money(params, 'balance')}.",
                loan,
            )
        case K.LOAN_REPAID:
            return Message(
                "Loan fully repaid",
                "Thank you. Your loan is fully repaid.",
                loan,
            )
        case K.LIMIT_INCREASED:
            return Message(
                "Your borrowing limit went up",
                f"You can now borrow up to {_money(params, 'limit')}.",
                "/credit/level",
            )
        case K.REFERRAL_JOINED:
            return Message(
                "A friend joined",
                "Someone you invited has joined LendWise. Thank you for sharing.",
                "/invite",
            )
        case K.SUPPORT_REPLY:
            preview = params.get("preview", "").strip()[:100]
            return Message(
                "LendWise support replied",
                preview or "We replied to your help request.",
                f"/support/tickets/{params.get('ticket_id', '')}",
            )
        case K.FINISH_SIGNUP:
            title, body = _finish_signup(
                params.get("days", "1"), params.get("name", "").strip()[:40]
            )
            return Message(title, body, "/kyc/documents")
    raise InvalidNotification(f"unknown notification kind {kind!r}")  # pragma: no cover


# Identifiers copied from the params into `data`, so the app can open the right screen.
_DATA_KEYS = ("loan_id", "application_id", "ticket_id")


@dataclass(slots=True)
class Notification:
    id: uuid.UUID
    source_key: str  # what caused it: an outbox event or a reminder; one notification per key
    borrower_id: str
    kind: NotificationKind
    title: str
    body: str
    data: dict[str, str]
    created_at: datetime
    read_at: datetime | None = None

    def __post_init__(self) -> None:
        if not self.borrower_id:
            raise InvalidNotification("a notification needs a borrower")
        if not self.source_key:
            raise InvalidNotification("a notification needs a source")
        self.created_at = require_utc(self.created_at, "created_at")
        if self.read_at is not None:
            self.read_at = require_utc(self.read_at, "read_at")

    @classmethod
    def create(
        cls,
        *,
        source_key: str,
        borrower_id: str,
        kind: NotificationKind,
        params: Mapping[str, str],
        at: datetime,
    ) -> Notification:
        message = render(kind, params)
        data = {k: params[k] for k in _DATA_KEYS if params.get(k)}
        data.update(kind=kind.value, route=message.route)
        return cls(
            id=uuid.uuid5(_NAMESPACE, source_key),
            source_key=source_key,
            borrower_id=borrower_id,
            kind=kind,
            title=message.title,
            body=message.body,
            data=data,
            created_at=at,
        )

    def mark_read(self, at: datetime) -> None:
        if self.read_at is None:
            self.read_at = require_utc(at, "at")


@dataclass(frozen=True, slots=True)
class Contact:
    """How to reach a borrower (identity context)."""

    phone: str | None
    email: str | None
    marketing_opt_in: bool


@dataclass(frozen=True, slots=True)
class Preferences:
    push: bool
    sms: bool
    email: bool
    marketing: bool

    @classmethod
    def default(cls, *, marketing: bool) -> Preferences:
        return cls(push=True, sms=True, email=True, marketing=marketing)


@dataclass(frozen=True, slots=True)
class PlannedChannel:
    channel: Channel
    allowed: bool
    reason: str = field(default="")  # why it is not sent


def plan_channels(
    kind: NotificationKind, prefs: Preferences, contact: Contact | None
) -> list[PlannedChannel]:
    """The outside channels that apply to `kind`, each allowed or not (with the reason)."""
    marketing_blocked = kind in MARKETING_KINDS and not prefs.marketing
    planned: list[PlannedChannel] = []

    def plan(channel: Channel, wanted: bool) -> None:
        if marketing_blocked:
            planned.append(PlannedChannel(channel, False, "no_marketing_consent"))
        elif not wanted:
            planned.append(PlannedChannel(channel, False, "turned_off"))
        else:
            planned.append(PlannedChannel(channel, True))

    plan(Channel.PUSH, prefs.push)
    if contact is not None and contact.phone and kind in SMS_KINDS:
        plan(Channel.SMS, prefs.sms or kind in TRANSACTIONAL_SMS)
    if contact is not None and contact.email:
        plan(Channel.EMAIL, prefs.email)
    return planned
