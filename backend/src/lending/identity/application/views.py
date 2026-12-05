"""Read models for the identity API (contract types `Me` and `Session`)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from lending.identity.domain.account import Account, BorrowerProfile
from lending.identity.domain.verification import IdentityStatus
from lending.shared.application.security import Actor


@dataclass(frozen=True, slots=True)
class PhoneStatusView:
    pin_set: bool


@dataclass(frozen=True, slots=True)
class PhoneVerificationView:
    phone_number: str | None
    verified_at: datetime | None


@dataclass(frozen=True, slots=True)
class ProfileView:
    """Contract type `BorrowerProfile`. `monthly_income` is a decimal string of whole UGX."""

    nationality: str
    district: str
    address: str
    employment_status: str | None
    occupation: str | None
    employer: str | None
    income_source: str | None
    monthly_income: str | None
    gender: str | None
    home_latitude: float | None = None
    home_longitude: float | None = None

    @classmethod
    def of(cls, profile: BorrowerProfile) -> ProfileView:
        return cls(
            nationality=profile.nationality,
            district=profile.district,
            address=profile.address,
            employment_status=(
                None if profile.employment_status is None else profile.employment_status.value
            ),
            occupation=profile.occupation,
            employer=profile.employer,
            income_source=None if profile.income_source is None else profile.income_source.value,
            monthly_income=(
                None if profile.monthly_income is None else str(profile.monthly_income.amount)
            ),
            gender=None if profile.gender is None else profile.gender.value,
            home_latitude=profile.home_latitude,
            home_longitude=profile.home_longitude,
        )


@dataclass(frozen=True, slots=True)
class ReferralView:
    """One friend who signed up with the borrower's invite code. `stage` is
    `signed_up` until their identity is verified, then `verified`."""

    phone: str
    joined_at: datetime
    stage: str


@dataclass(frozen=True, slots=True)
class ReferralsView:
    """Contract type `Referrals`: the borrower's invite code and who used it."""

    invite_code: str | None
    signed_up: int
    verified: int
    friends: list[ReferralView]


@dataclass(frozen=True, slots=True)
class MeView:
    id: str
    roles: tuple[str, ...]
    email: str | None
    email_verified: bool
    display_name: str | None
    mobile_money_number: str | None
    phone_number: str | None  # the number a borrower signs in with
    marketing_opt_in: bool
    credit_profile_completed: bool
    onboarding_completed: bool
    identity_status: str
    # None until onboarded, and for onboardings recorded before profiles existed (re-onboard).
    profile: ProfileView | None
    # The borrower's profile photo version (ADR 0021); None when there is none.
    avatar_version: int | None

    @classmethod
    def of_account(
        cls, account: Account, identity_status: IdentityStatus, avatar_version: int | None
    ) -> MeView:
        return cls(
            id=str(account.id),
            roles=tuple(sorted(account.roles)),
            email=account.email,
            email_verified=account.email_verified,
            display_name=account.display_name,
            mobile_money_number=account.mobile_money_number,
            phone_number=account.login_phone,
            marketing_opt_in=account.marketing_opt_in,
            credit_profile_completed=account.credit_profile is not None,
            onboarding_completed=account.onboarding_completed,
            identity_status=identity_status.value,
            profile=(
                None
                if account.onboarding is None or account.onboarding.profile is None
                else ProfileView.of(account.onboarding.profile)
            ),
            avatar_version=avatar_version,
        )

    @classmethod
    def of_actor(cls, actor: Actor) -> MeView:
        """A caller without an account (development staff headers)."""
        return cls(
            id=actor.id,
            roles=tuple(sorted(role.value for role in actor.roles)),
            email=actor.email,
            email_verified=actor.email_verified,
            display_name=actor.display_name,
            mobile_money_number=None,
            phone_number=None,
            marketing_opt_in=False,
            credit_profile_completed=False,
            onboarding_completed=False,
            identity_status=IdentityStatus.NOT_STARTED.value,
            profile=None,
            avatar_version=None,
        )


@dataclass(frozen=True, slots=True)
class SessionView:
    token: str
    expires_at: str
    me: MeView


@dataclass(frozen=True, slots=True)
class ResetCodeView:
    """Contract type `ResetCodeView`: a single-use token that lets the holder set a new password."""

    reset_token: str
    expires_at: str
