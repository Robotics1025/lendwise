"""Staff read models of borrower accounts and the audit log (contract types `CustomerSummary`,
`CustomerPage`, `Customer`, `AuditLogEntry` and `AuditLogPage`).

Numbers are personal data: the NIN shows only its last four characters, and phone numbers only
their last three digits unless the reader holds the `operations` role.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from lending.identity.application.ports import AuditEntry, AuditRecord
from lending.identity.domain.account import Account, BorrowerProfile
from lending.identity.domain.verification import IdentityStatus, IdentityVerification, mask
from lending.shared.application.serialization import to_primitive


def mask_number(number: str | None, *, full: bool) -> str | None:
    if number is None:
        return None
    return number if full else mask(number, keep=3)


def full_name(account: Account) -> str | None:
    if account.onboarding is not None:
        return account.onboarding.full_name
    return account.display_name


def _iso(value: Any) -> str | None:
    return None if value is None else str(value.isoformat())


@dataclass(frozen=True, slots=True)
class CustomerSummaryView:
    id: str
    full_name: str | None
    phone: str | None
    identity_status: str
    created_at: str

    @classmethod
    def of(
        cls, account: Account, status: IdentityStatus | None, *, full_numbers: bool
    ) -> CustomerSummaryView:
        return cls(
            id=str(account.id),
            full_name=full_name(account),
            phone=mask_number(account.login_phone, full=full_numbers),
            identity_status=(status or IdentityStatus.NOT_STARTED).value,
            created_at=account.created_at.isoformat(),
        )


@dataclass(frozen=True, slots=True)
class CustomerPage:
    items: tuple[CustomerSummaryView, ...]
    next_cursor: str | None

    def to_dict(self) -> dict[str, Any]:
        return dict(to_primitive(self))


@dataclass(frozen=True, slots=True)
class AuditLogEntryView:
    id: str
    occurred_at: str
    actor_id: str
    action: str
    account_id: str
    detail: dict[str, str]

    @classmethod
    def of(cls, record: AuditRecord) -> AuditLogEntryView:
        return cls.of_entry(str(record.id), record.entry)

    @classmethod
    def of_entry(cls, id: str, entry: AuditEntry) -> AuditLogEntryView:
        return cls(
            id=id,
            occurred_at=entry.occurred_at.isoformat(),
            actor_id=entry.actor_id,
            action=entry.action,
            account_id=str(entry.account_id),
            detail={str(k): str(v) for k, v in entry.detail.items()},
        )


@dataclass(frozen=True, slots=True)
class AuditLogPage:
    items: tuple[AuditLogEntryView, ...]
    next_cursor: str | None

    def to_dict(self) -> dict[str, Any]:
        return dict(to_primitive(self))


@dataclass(frozen=True, slots=True)
class ConsentView:
    kind: str
    granted: bool
    recorded_at: str
    notice_version: str


@dataclass(frozen=True, slots=True)
class ProfileView:
    """What the borrower declared at onboarding; self-declared and unverified."""

    nationality: str
    district: str
    address: str
    gender: str | None
    employment_status: str | None
    occupation: str | None
    employer: str | None
    income_source: str | None
    monthly_income: str | None  # whole UGX

    @classmethod
    def of(cls, p: BorrowerProfile) -> ProfileView:
        return cls(
            nationality=p.nationality,
            district=p.district,
            address=p.address,
            gender=None if p.gender is None else p.gender.value,
            employment_status=None if p.employment_status is None else p.employment_status.value,
            occupation=p.occupation,
            employer=p.employer,
            income_source=None if p.income_source is None else p.income_source.value,
            monthly_income=None if p.monthly_income is None else str(p.monthly_income.amount),
        )


@dataclass(frozen=True, slots=True)
class CustomerIdentityView:
    status: str
    nin_masked: str | None
    card_number_masked: str | None
    submitted_at: str | None
    decided_at: str | None
    decided_by: str | None
    reason_code: str | None

    @classmethod
    def of(cls, verification: IdentityVerification | None) -> CustomerIdentityView:
        details = None if verification is None else verification.details
        review = None if verification is None else verification.review
        return cls(
            status=(
                IdentityStatus.NOT_STARTED if verification is None else verification.status
            ).value,
            nin_masked=None if details is None else details.nin_masked,
            card_number_masked=None if details is None else details.card_number_masked,
            submitted_at=None if verification is None else _iso(verification.submitted_at),
            decided_at=None if review is None else review.decided_at.isoformat(),
            decided_by=None if review is None else review.decided_by,
            reason_code=None if review is None else review.reason_code,
        )


@dataclass(frozen=True, slots=True)
class ReferredFriendView:
    id: str
    phone: str
    joined_at: str


@dataclass(frozen=True, slots=True)
class CustomerView:
    """Contract type `Customer`: one borrower for the staff Customer 360 page."""

    id: str
    full_name: str | None
    email: str | None
    sign_in_phone: str | None
    mobile_money_number: str | None
    active: bool
    created_at: str
    last_sign_in_at: str | None
    onboarding_completed_at: str | None
    profile: ProfileView | None
    identity: CustomerIdentityView
    identity_history: tuple[AuditLogEntryView, ...]
    consents: tuple[ConsentView, ...]
    marketing_opt_in: bool
    invite_code: str | None
    referral_code_used: str | None
    referred: tuple[ReferredFriendView, ...]
    # The borrower's chosen profile photo (ADR 0021): not ID evidence. None when there is none.
    avatar_version: int | None

    @classmethod
    def of(
        cls,
        account: Account,
        verification: IdentityVerification | None,
        history: list[AuditRecord],
        referred: list[Account],
        *,
        full_numbers: bool,
        avatar_version: int | None = None,
    ) -> CustomerView:
        onboarding = account.onboarding
        return cls(
            id=str(account.id),
            full_name=full_name(account),
            email=account.email,
            sign_in_phone=mask_number(account.login_phone, full=full_numbers),
            mobile_money_number=mask_number(account.mobile_money_number, full=full_numbers),
            active=account.active,
            created_at=account.created_at.isoformat(),
            last_sign_in_at=_iso(account.last_sign_in_at),
            onboarding_completed_at=None if onboarding is None else _iso(onboarding.completed_at),
            profile=(
                None
                if onboarding is None or onboarding.profile is None
                else ProfileView.of(onboarding.profile)
            ),
            identity=CustomerIdentityView.of(verification),
            identity_history=tuple(AuditLogEntryView.of(r) for r in history),
            consents=(
                ()
                if onboarding is None
                else tuple(
                    ConsentView(c.kind, c.granted, c.recorded_at.isoformat(), c.notice_version)
                    for c in onboarding.consents
                )
            ),
            marketing_opt_in=account.marketing_opt_in,
            invite_code=account.invite_code,
            referral_code_used=account.referral_code,
            referred=tuple(
                ReferredFriendView(
                    str(f.id),
                    mask_number(f.login_phone, full=full_numbers) or "",
                    f.created_at.isoformat(),
                )
                for f in referred
                if f.login_phone is not None
            ),
            avatar_version=avatar_version,
        )

    def to_dict(self) -> dict[str, Any]:
        return dict(to_primitive(self))


@dataclass(frozen=True, slots=True)
class FollowUpView:
    customer_id: str
    outcome: str
    recorded_at: str
    recorded_by: str

    @classmethod
    def of(cls, entry: AuditEntry) -> FollowUpView:
        return cls(
            customer_id=str(entry.account_id),
            outcome=str(entry.detail.get("outcome", "")),
            recorded_at=entry.occurred_at.isoformat(),
            recorded_by=entry.actor_id,
        )

    def to_dict(self) -> dict[str, Any]:
        return dict(to_primitive(self))


@dataclass(frozen=True, slots=True)
class FollowUpList:
    items: tuple[FollowUpView, ...]

    def to_dict(self) -> dict[str, Any]:
        return dict(to_primitive(self))
