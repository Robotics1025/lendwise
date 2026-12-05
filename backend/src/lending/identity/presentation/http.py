"""HTTP API for borrower accounts and sessions (docs/api/mvp-contract.md "Accounts")."""

from __future__ import annotations

from typing import Annotated, Literal, cast

from fastapi import APIRouter, Depends, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field

from lending.identity.application.errors import InvalidSession
from lending.identity.application.phone_codes import CodesUnavailable, PhoneCodeService
from lending.identity.application.service import IdentityService
from lending.identity.application.views import (
    MeView,
    PhoneStatusView,
    PhoneVerificationView,
    ReferralsView,
    ResetCodeView,
    SessionView,
)
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import bearer_token, current_actor

router = APIRouter(prefix="/v1", tags=["identity"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
ACCEPTED = {"status": "verification_sent"}
RESET_CODE_SENT = {"status": "reset_code_sent"}


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Credentials(_Strict):
    # Bounds here only cap input size; the 10-128 password rule is a domain rule (422 + detail).
    email: str = Field(min_length=1, max_length=320)
    password: str = Field(min_length=1, max_length=1024)


class EmailRequest(_Strict):
    email: str = Field(min_length=1, max_length=320)


class EmailCodeRequest(_Strict):
    email: str = Field(min_length=1, max_length=320)
    code: str = Field(pattern=r"^[0-9]{6}$")


class PasswordRequest(_Strict):
    # Bound here only caps input size; the 10-128 rule is a domain rule (422 + detail).
    password: str = Field(min_length=1, max_length=1024)


class ResetPasswordRequest(_Strict):
    reset_token: str = Field(min_length=1, max_length=512)
    # Bound here only caps input size; the 10-128 rule is a domain rule (422 + detail).
    password: str = Field(min_length=1, max_length=1024)


class TokenRequest(_Strict):
    token: str = Field(min_length=1, max_length=512)


class GoogleRequest(_Strict):
    id_token: str = Field(min_length=1, max_length=8192)


class PhoneSignInRequest(_Strict):
    id_token: str = Field(min_length=1, max_length=8192)
    # Bound here only caps input size; the 4-digit rule is a domain rule (422 + detail).
    pin: str = Field(min_length=1, max_length=64)
    # Bound here only caps input size; the format is a domain rule (422 + detail).
    referral_code: str | None = Field(default=None, max_length=64)
    marketing_opt_in: bool = False


class ResetPinRequest(_Strict):
    id_token: str = Field(min_length=1, max_length=8192)
    pin: str = Field(min_length=1, max_length=64)
    national_id: str | None = Field(default=None, max_length=32)


class CreditProfileRequest(_Strict):
    # Bounds cap input size; the offered answers are a domain rule (422 + detail).
    residence_years: str = Field(max_length=32)
    home_owner: str = Field(max_length=32)
    relationship_status: str = Field(max_length=32)
    dependants: str = Field(max_length=32)
    in_school: str | None = Field(default=None, max_length=32)
    education: str = Field(max_length=32)
    employment: str = Field(max_length=32)
    job_role: str | None = Field(default=None, max_length=200)
    industry: str = Field(max_length=120)
    job_years: str | None = Field(default=None, max_length=32)
    pay_frequency: str = Field(max_length=32)
    income_band: str = Field(max_length=32)
    other_income: str | None = Field(default=None, max_length=600)
    borrowed_last_year: str = Field(max_length=32)
    family_phone: str = Field(max_length=32)
    family_name: str = Field(max_length=200)
    family_relationship: str | None = Field(default=None, max_length=32)
    # One contact only (the family member). Older app versions still send a second
    # "reference" contact; it is accepted and ignored.
    reference_phone: str | None = Field(default=None, max_length=32)
    reference_name: str | None = Field(default=None, max_length=200)
    reference_relationship: str | None = Field(default=None, max_length=32)
    email: str | None = Field(default=None, max_length=320)
    heard_from: str = Field(max_length=32)


class MarketingRequest(_Strict):
    subscribed: bool


class ChangePinRequest(_Strict):
    current_pin: str = Field(min_length=1, max_length=64)
    new_pin: str = Field(min_length=1, max_length=64)


class Consents(_Strict):
    privacy_notice: bool
    credit_reference_check: bool
    accurate_information: bool
    identity_verification: bool
    marketing: bool


class ProfileRequest(_Strict):
    # Bounds here only cap input size; the exact lengths and the income rule are domain rules
    # (422 with a readable detail).
    nationality: str = Field(max_length=200)
    district: str = Field(max_length=200)
    address: str = Field(max_length=400)
    employment_status: (
        Literal["employed", "self_employed", "student", "unemployed", "other"] | None
    ) = None
    occupation: str | None = Field(default=None, max_length=300)
    employer: str | None = Field(default=None, max_length=300)
    income_source: (
        Literal["salary", "business", "farming", "remittances", "pension", "other"] | None
    ) = None
    # decimal string of whole UGX, e.g. "1200000"
    monthly_income: str | None = Field(default=None, max_length=32)
    gender: Literal["male", "female"] | None = None
    # The home map pin from the phone's location (optional; both or neither).
    home_latitude: float | None = None
    home_longitude: float | None = None


class OnboardingRequest(_Strict):
    full_name: str = Field(max_length=200)
    mobile_money_number: str = Field(max_length=32)
    consents: Consents
    profile: ProfileRequest


def get_service(request: Request) -> IdentityService:
    return cast(IdentityService, request.app.state.identity_service)


Service = Annotated[IdentityService, Depends(get_service)]


@router.post("/auth/signup", status_code=status.HTTP_202_ACCEPTED)
def signup(body: EmailRequest, service: Service) -> dict[str, str]:
    service.signup(body.email)
    return ACCEPTED


@router.post("/auth/resend-verification", status_code=status.HTTP_202_ACCEPTED)
def resend_verification(body: EmailRequest, service: Service) -> dict[str, str]:
    service.resend_verification(body.email)
    return ACCEPTED


@router.post("/auth/verify-email", response_model=SessionView)
def verify_email(body: TokenRequest, service: Service) -> SessionView:
    return service.verify_email(body.token)


@router.post("/auth/verify-email-code", response_model=SessionView)
def verify_email_code(body: EmailCodeRequest, service: Service) -> SessionView:
    return service.verify_email_code(body.email, body.code)


@router.post("/auth/forgot-password", status_code=status.HTTP_202_ACCEPTED)
def forgot_password(body: EmailRequest, service: Service) -> dict[str, str]:
    service.forgot_password(body.email)
    return RESET_CODE_SENT


@router.post("/auth/verify-reset-code", response_model=ResetCodeView)
def verify_reset_code(body: EmailCodeRequest, service: Service) -> ResetCodeView:
    return service.verify_reset_code(body.email, body.code)


@router.post("/auth/reset-password", response_model=SessionView)
def reset_password(body: ResetPasswordRequest, service: Service) -> SessionView:
    return service.reset_password(body.reset_token, body.password)


@router.post("/auth/login", response_model=SessionView)
def login(body: Credentials, service: Service) -> SessionView:
    return service.login(body.email, body.password)


@router.post("/auth/google", response_model=SessionView)
def google_sign_in(body: GoogleRequest, service: Service) -> SessionView:
    return service.google_sign_in(body.id_token)


class PhoneCodeRequest(_Strict):
    phone: str = Field(min_length=9, max_length=20)


class PhoneCodeCheck(_Strict):
    phone: str = Field(min_length=9, max_length=20)
    code: str = Field(pattern=r"^[0-9]{6}$")


def get_phone_codes(request: Request) -> PhoneCodeService:
    service = getattr(request.app.state, "phone_code_service", None)
    if service is None:
        raise CodesUnavailable("SMS codes are not configured on this server")
    return cast(PhoneCodeService, service)


PhoneCodes = Annotated[PhoneCodeService, Depends(get_phone_codes)]


@router.post("/auth/phone/code", status_code=status.HTTP_202_ACCEPTED)
def send_phone_code(body: PhoneCodeRequest, codes: PhoneCodes) -> dict[str, object]:
    """Text a 6-digit sign-in code to a Uganda number (ADR 0034)."""
    sent = codes.send(body.phone)
    return {"phone": sent.phone, "expires_in": sent.expires_in, "resend_after": sent.resend_after}


@router.post("/auth/phone/code/verify")
def verify_phone_code(body: PhoneCodeCheck, codes: PhoneCodes) -> dict[str, str]:
    """A right code returns a phone token for /auth/phone, /status and /reset-pin."""
    return {"id_token": codes.verify(body.phone, body.code).id_token}


@router.post("/auth/phone", response_model=SessionView)
def phone_sign_in(body: PhoneSignInRequest, service: Service) -> SessionView:
    return service.phone_sign_in(body.id_token, body.pin, body.referral_code, body.marketing_opt_in)


@router.post("/auth/phone/status", response_model=PhoneStatusView)
def phone_status(body: GoogleRequest, service: Service) -> PhoneStatusView:
    return service.phone_status(body.id_token)


@router.post("/auth/phone/reset-pin", response_model=SessionView)
def reset_pin(body: ResetPinRequest, service: Service) -> SessionView:
    return service.reset_pin(body.id_token, body.pin, body.national_id)


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request, service: Service) -> Response:
    token = bearer_token(request)
    if token is None:
        raise InvalidSession("missing bearer token")
    service.logout(token)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=MeView)
def me(actor: CurrentActor, service: Service) -> MeView:
    return service.me(actor)


@router.post("/me/password", response_model=MeView)
def set_password(body: PasswordRequest, actor: CurrentActor, service: Service) -> MeView:
    return service.set_first_password(actor, body.password)


class StaffNameRequest(_Strict):
    full_name: str = Field(min_length=1, max_length=200)


class ChangePasswordRequest(_Strict):
    current_password: str = Field(min_length=1, max_length=1024)
    new_password: str = Field(min_length=1, max_length=1024)


@router.patch("/me/staff-profile", response_model=MeView)
def rename_staff(body: StaffNameRequest, actor: CurrentActor, service: Service) -> MeView:
    return service.rename_staff(actor, body.full_name)


@router.post("/me/staff-password", response_model=SessionView)
def change_staff_password(
    body: ChangePasswordRequest, actor: CurrentActor, service: Service
) -> SessionView:
    return service.change_staff_password(actor, body.current_password, body.new_password)


@router.put("/me/credit-profile", response_model=MeView)
def save_credit_profile(
    body: CreditProfileRequest, actor: CurrentActor, service: Service
) -> MeView:
    return service.save_credit_profile(
        actor,
        body.model_dump(exclude={"reference_phone", "reference_name", "reference_relationship"}),
    )


@router.post("/me/marketing", response_model=MeView)
def set_marketing(body: MarketingRequest, actor: CurrentActor, service: Service) -> MeView:
    return service.set_marketing(actor, body.subscribed)


@router.get("/me/referrals", response_model=ReferralsView)
def my_referrals(actor: CurrentActor, service: Service) -> ReferralsView:
    return service.my_referrals(actor)


@router.post("/me/pin", status_code=status.HTTP_204_NO_CONTENT)
def change_pin(body: ChangePinRequest, actor: CurrentActor, service: Service) -> Response:
    service.change_pin(actor, body.current_pin, body.new_pin)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/me/onboarding", response_model=MeView)
def complete_onboarding(body: OnboardingRequest, actor: CurrentActor, service: Service) -> MeView:
    return service.complete_onboarding(
        actor,
        full_name=body.full_name,
        mobile_money_number=body.mobile_money_number,
        consents=body.consents.model_dump(),
        profile=body.profile.model_dump(),
    )


@router.get("/me/phone-verification", response_model=PhoneVerificationView)
def phone_verification(actor: CurrentActor, service: Service) -> PhoneVerificationView:
    return service.phone_verification(actor)


@router.post("/me/phone-verification", response_model=PhoneVerificationView)
def verify_phone(
    body: GoogleRequest, actor: CurrentActor, service: Service
) -> PhoneVerificationView:
    return service.verify_phone(actor, body.id_token)
