"""HTTP API for loan applications. Translates requests to commands; holds no business rules.

Responses are rendered from `ApplicationView.to_dict()` so staff-only fields that the service left
out for a borrower (`decision.actor_id`, `decision.note`) are absent, not null.
"""

from __future__ import annotations

from typing import Annotated, Literal, cast
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Header, Query, Request, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from lending.origination.application.commands import (
    AcceptOffer,
    ApplicantInput,
    AssignApplication,
    DecideApplication,
    SubmitApplication,
)
from lending.origination.application.credit_checks import CreditCheckService
from lending.origination.application.queries import MAX_LIMIT
from lending.origination.application.service import OriginationService
from lending.origination.application.views import ApplicationPage, ApplicationView
from lending.origination.domain.credit_check import CreditCheck
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

router = APIRouter(prefix="/v1/loan-applications", tags=["loan-applications"])
me_router = APIRouter(prefix="/v1/me", tags=["loan-applications"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
IdempotencyKey = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=128)]
# A decimal string, never a JSON number, so no float ever touches an amount (ADR 0002).
AMOUNT_PATTERN = r"^\d{1,18}(\.\d{1,4})?$"


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class ApplicantRequest(_Strict):
    """Contract `ApplicantDetails`. NIN, date of birth and mobile money number come from the
    borrower's account, so they are not accepted here."""

    purpose: str = Field(max_length=200)
    # Optional since ADR 0014: the app asks only for the purpose.
    # `salaried` is the older spelling of `salary`, still accepted (ADR 0025).
    income_source: (
        Literal[
            "salary",
            "business",
            "farming",
            "casual",
            "remittances",
            "pension",
            "other",
            "salaried",
        ]
        | None
    ) = None
    monthly_income: str | None = Field(default=None, pattern=AMOUNT_PATTERN)
    existing_loans: str | None = Field(default=None, pattern=AMOUNT_PATTERN)
    weekly_affordable_repayment: str | None = Field(default=None, pattern=AMOUNT_PATTERN)


class SubmitApplicationRequest(_Strict):
    """The borrower is the authenticated caller, so it is deliberately not a field here."""

    product_id: str = Field(min_length=1, max_length=64)
    product_version: int = Field(ge=1)
    amount: str = Field(pattern=AMOUNT_PATTERN)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    term: int = Field(ge=1, le=600)
    term_unit: Literal["day", "month"]
    applicant: ApplicantRequest


class AssignmentRequest(_Strict):
    assignee_id: str = Field(min_length=1, max_length=128)


class DecisionRequest(_Strict):
    outcome: Literal["approve", "reject"]
    reason_codes: list[Annotated[str, Field(min_length=1, max_length=16)]] = Field(
        min_length=1, max_length=4
    )
    note: str = Field(default="", max_length=1000)


class AcceptanceRequest(_Strict):
    quote_total_repayable: str = Field(pattern=AMOUNT_PATTERN)
    confirmation_text: str = Field(min_length=1, max_length=300)


def get_service(request: Request) -> OriginationService:
    return cast(OriginationService, request.app.state.origination_service)


Service = Annotated[OriginationService, Depends(get_service)]


def get_credit_checks(request: Request) -> CreditCheckService | None:
    return cast(
        "CreditCheckService | None", getattr(request.app.state, "credit_check_service", None)
    )


CreditChecks = Annotated[CreditCheckService | None, Depends(get_credit_checks)]


def credit_check_json(check: CreditCheck | None, *, enabled: bool) -> dict[str, object]:
    """Staff view of the newest bureau check (decimals as strings, like money)."""
    if check is None:
        return {"enabled": enabled, "check": None}
    return {
        "enabled": enabled,
        "check": {
            "status": check.status.value,
            "provider": check.provider,
            "checked_at": check.checked_at.isoformat(),
            "reference": check.reference,
            "open_loans": check.open_loans,
            "worst_days_in_arrears": check.worst_days_in_arrears,
            "note": check.note,
            "scores": [
                {
                    "source": sc.source,
                    "score": None if sc.score is None else f"{sc.score:f}",
                    "band": sc.band,
                    "rating": sc.rating,
                    "default_probability_percent": None
                    if sc.default_probability_percent is None
                    else f"{sc.default_probability_percent:f}",
                    "period": sc.period,
                    "no_file": sc.no_file,
                    "note": sc.note,
                }
                for sc in check.scores
            ],
        },
    }


def render(view: ApplicationView, status_code: int = status.HTTP_200_OK) -> JSONResponse:
    return JSONResponse(status_code=status_code, content=view.to_dict())


Limit = Annotated[int, Query(ge=1, le=MAX_LIMIT)]
Cursor = Annotated[str | None, Query(max_length=512)]


@me_router.get("/loan-applications", response_model=ApplicationPage)
def list_my_applications(
    actor: CurrentActor, service: Service, cursor: Cursor = None, limit: Limit = 20
) -> JSONResponse:
    return JSONResponse(service.list_mine(actor, cursor=cursor, limit=limit).to_dict())


@router.get("", response_model=ApplicationPage)
def list_applications(
    actor: CurrentActor,
    service: Service,
    status_filter: Annotated[
        str | None,
        Query(alias="status", max_length=200, description="comma-separated statuses"),
    ] = None,
    assignee: Annotated[str | None, Query(max_length=128, description='an id, or "me"')] = None,
    cursor: Cursor = None,
    limit: Limit = 20,
) -> JSONResponse:
    statuses = tuple(s for s in (status_filter or "").split(",") if s)
    page = service.list_applications(
        actor, statuses=statuses, assignee=assignee, cursor=cursor, limit=limit
    )
    return JSONResponse(page.to_dict())


@router.post("", status_code=status.HTTP_201_CREATED, response_model=ApplicationView)
def submit_application(
    body: SubmitApplicationRequest,
    actor: CurrentActor,
    service: Service,
    idempotency_key: IdempotencyKey,
    background: BackgroundTasks,
    checks: CreditChecks,
) -> JSONResponse:
    command = SubmitApplication(
        idempotency_key=idempotency_key,
        borrower_id=actor.id,
        product_id=body.product_id,
        product_version=body.product_version,
        amount=body.amount,
        currency=body.currency,
        term=body.term,
        term_unit=body.term_unit,
        applicant=ApplicantInput(**body.applicant.model_dump()),
    )
    view = service.submit(actor, command)
    if checks is not None and checks.enabled:
        # After the response is sent, so the applicant never waits for the bureau (ADR 0030).
        background.add_task(checks.run_safely, UUID(view.id))
    return render(view, status.HTTP_201_CREATED)


@router.get("/{application_id}/credit-check")
def get_credit_check(
    application_id: str, actor: CurrentActor, checks: CreditChecks
) -> JSONResponse:
    if checks is None:
        return JSONResponse({"enabled": False, "check": None})
    return JSONResponse(
        credit_check_json(checks.get(actor, application_id), enabled=checks.enabled)
    )


@router.post("/{application_id}/credit-check")
def run_credit_check(
    application_id: str, actor: CurrentActor, checks: CreditChecks
) -> JSONResponse:
    """Ask the bureau again (staff), for example after it could not be reached."""
    if checks is None or not checks.enabled:
        return JSONResponse(
            {"error": "credit_checks_off", "detail": "No credit bureau is set up."}, status_code=409
        )
    return JSONResponse(credit_check_json(checks.recheck(actor, application_id), enabled=True))


@router.get("/{application_id}", response_model=ApplicationView)
def get_application(application_id: str, actor: CurrentActor, service: Service) -> JSONResponse:
    return render(service.get(actor, application_id))


@router.post("/{application_id}/assignment", response_model=ApplicationView)
def assign_application(
    application_id: str,
    body: AssignmentRequest,
    actor: CurrentActor,
    service: Service,
    idempotency_key: IdempotencyKey,
) -> JSONResponse:
    command = AssignApplication(
        idempotency_key=idempotency_key,
        application_id=application_id,
        assignee_id=body.assignee_id,
    )
    return render(service.assign(actor, command))


@router.post("/{application_id}/decision", response_model=ApplicationView)
def decide_application(
    application_id: str,
    body: DecisionRequest,
    actor: CurrentActor,
    service: Service,
    idempotency_key: IdempotencyKey,
) -> JSONResponse:
    command = DecideApplication(
        idempotency_key=idempotency_key,
        application_id=application_id,
        outcome=body.outcome,
        reason_codes=tuple(body.reason_codes),
        note=body.note,
    )
    return render(service.decide(actor, command))


@router.post("/{application_id}/offer/acceptance", response_model=ApplicationView)
def accept_offer(
    application_id: str,
    body: AcceptanceRequest,
    actor: CurrentActor,
    service: Service,
    idempotency_key: IdempotencyKey,
) -> JSONResponse:
    command = AcceptOffer(
        idempotency_key=idempotency_key,
        application_id=application_id,
        quote_total_repayable=body.quote_total_repayable,
        confirmation_text=body.confirmation_text,
    )
    return render(service.accept_offer(actor, command))
