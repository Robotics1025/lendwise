"""HTTP API for borrower accounts and sessions (docs/api/mvp-contract.md "Accounts")."""

from __future__ import annotations

from typing import Annotated, cast

from fastapi import APIRouter, Depends, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field

from lending.identity.application.errors import InvalidSession
from lending.identity.application.service import IdentityService
from lending.identity.application.views import MeView, SessionView
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import bearer_token, current_actor

router = APIRouter(prefix="/v1", tags=["identity"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
ACCEPTED = {"status": "verification_sent"}


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Credentials(_Strict):
    # Bounds here only cap input size; the 10-128 password rule is a domain rule (422 + detail).
    email: str = Field(min_length=1, max_length=320)
    password: str = Field(min_length=1, max_length=1024)


class EmailRequest(_Strict):
    email: str = Field(min_length=1, max_length=320)


class TokenRequest(_Strict):
    token: str = Field(min_length=1, max_length=512)


class GoogleRequest(_Strict):
    id_token: str = Field(min_length=1, max_length=8192)


class Consents(_Strict):
    privacy_notice: bool
    credit_reference_check: bool
    marketing: bool


class OnboardingRequest(_Strict):
    full_name: str = Field(max_length=200)
    mobile_money_number: str = Field(max_length=32)
    consents: Consents


def get_service(request: Request) -> IdentityService:
    return cast(IdentityService, request.app.state.identity_service)


Service = Annotated[IdentityService, Depends(get_service)]


@router.post("/auth/signup", status_code=status.HTTP_202_ACCEPTED)
def signup(body: Credentials, service: Service) -> dict[str, str]:
    service.signup(body.email, body.password)
    return ACCEPTED


@router.post("/auth/resend-verification", status_code=status.HTTP_202_ACCEPTED)
def resend_verification(body: EmailRequest, service: Service) -> dict[str, str]:
    service.resend_verification(body.email)
    return ACCEPTED


@router.post("/auth/verify-email", response_model=SessionView)
def verify_email(body: TokenRequest, service: Service) -> SessionView:
    return service.verify_email(body.token)


@router.post("/auth/login", response_model=SessionView)
def login(body: Credentials, service: Service) -> SessionView:
    return service.login(body.email, body.password)


@router.post("/auth/google", response_model=SessionView)
def google_sign_in(body: GoogleRequest, service: Service) -> SessionView:
    return service.google_sign_in(body.id_token)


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


@router.post("/me/onboarding", response_model=MeView)
def complete_onboarding(body: OnboardingRequest, actor: CurrentActor, service: Service) -> MeView:
    return service.complete_onboarding(
        actor,
        full_name=body.full_name,
        mobile_money_number=body.mobile_money_number,
        consents=body.consents.model_dump(),
    )
