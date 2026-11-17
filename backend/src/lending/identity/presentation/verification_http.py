"""HTTP API for identity verification (docs/api/mvp-contract.md "Identity verification")."""

from __future__ import annotations

from typing import Annotated, Literal, cast

from fastapi import APIRouter, Depends, File, Form, Header, Query, Request, Response, UploadFile
from fastapi import status as http_status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from lending.identity.application.verification_service import (
    MAX_LIMIT,
    DecideIdentity,
    IdentityVerificationService,
)
from lending.identity.application.verification_views import (
    IdentityReviewPage,
    IdentityReviewView,
    IdentityView,
)
from lending.identity.domain.verification import MAX_DOCUMENT_BYTES
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

me_router = APIRouter(prefix="/v1/me/identity", tags=["identity-verification"])
staff_router = APIRouter(prefix="/v1/identity-reviews", tags=["identity-reviews"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
IdempotencyKey = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=128)]
DocumentKindParam = Literal["id_front", "id_back", "selfie", "profile_photo", "income_proof"]
# Never cache ID data in browsers or proxies.
NO_STORE = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class IdentityDetailsRequest(_Strict):
    # Bounds cap input size; the exact formats are domain rules (422 with a readable detail).
    nin: str = Field(max_length=32)
    card_number: str = Field(max_length=32)
    date_of_birth: str = Field(max_length=10)


class IdentityDecisionRequest(_Strict):
    outcome: Literal["verify", "reject"]
    reason_code: str = Field(min_length=1, max_length=64)
    note: str = Field(default="", max_length=1000)


def get_service(request: Request) -> IdentityVerificationService:
    return cast(IdentityVerificationService, request.app.state.identity_verification_service)


Service = Annotated[IdentityVerificationService, Depends(get_service)]


def render(
    body: IdentityView | IdentityReviewView | IdentityReviewPage, code: int = 200
) -> JSONResponse:
    return JSONResponse(status_code=code, content=body.to_dict(), headers=NO_STORE)


# --- Borrower ------------------------------------------------------------------------------


@me_router.get("", response_model=IdentityView)
def my_identity(actor: CurrentActor, service: Service) -> JSONResponse:
    return render(service.view(actor))


@me_router.put("", response_model=IdentityView)
def save_identity_details(
    body: IdentityDetailsRequest, actor: CurrentActor, service: Service
) -> JSONResponse:
    view = service.save_details(
        actor, nin=body.nin, card_number=body.card_number, date_of_birth=body.date_of_birth
    )
    return render(view)


@me_router.post("/documents", status_code=http_status.HTTP_201_CREATED, response_model=IdentityView)
def upload_identity_document(
    kind: Annotated[DocumentKindParam, Form()],
    file: Annotated[UploadFile, File()],
    actor: CurrentActor,
    service: Service,
) -> JSONResponse:
    # One byte past the limit is enough to know the file is too large.
    data = file.file.read(MAX_DOCUMENT_BYTES + 1)
    view = service.upload_document(actor, kind=kind, data=data)
    return render(view, http_status.HTTP_201_CREATED)


@me_router.post("/submission", response_model=IdentityView)
def submit_identity(actor: CurrentActor, service: Service) -> JSONResponse:
    return render(service.submit(actor))


# --- Staff ---------------------------------------------------------------------------------


@staff_router.get("", response_model=IdentityReviewPage)
def list_identity_reviews(
    actor: CurrentActor,
    service: Service,
    status_filter: Annotated[
        str | None,
        Query(alias="status", max_length=200, description="comma-separated statuses"),
    ] = None,
    cursor: Annotated[str | None, Query(max_length=512)] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = 20,
) -> JSONResponse:
    statuses = [s for s in (status_filter or "").split(",") if s]
    return render(service.list_reviews(actor, statuses=statuses, cursor=cursor, limit=limit))


@staff_router.get("/{account_id}", response_model=IdentityReviewView)
def get_identity_review(account_id: str, actor: CurrentActor, service: Service) -> JSONResponse:
    return render(service.get_review(actor, account_id))


@staff_router.get(
    "/{account_id}/documents/{kind}",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}, "application/pdf": {}}}},
)
def read_identity_document(
    account_id: str, kind: DocumentKindParam, actor: CurrentActor, service: Service
) -> Response:
    document = service.read_document(actor, account_id, kind)
    headers = dict(NO_STORE)
    if document.content_type == "application/pdf":
        # A PDF is never rendered inline in the console's origin; it downloads, and any
        # script in it is sandboxed (ADR 0022).
        headers["Content-Disposition"] = f'attachment; filename="{kind}.pdf"'
        headers["Content-Security-Policy"] = "sandbox"
    return Response(content=document.data, media_type=document.content_type, headers=headers)


@staff_router.post("/{account_id}/decision", response_model=IdentityReviewView)
def decide_identity(
    account_id: str,
    body: IdentityDecisionRequest,
    actor: CurrentActor,
    service: Service,
    idempotency_key: IdempotencyKey,
) -> JSONResponse:
    command = DecideIdentity(
        idempotency_key=idempotency_key,
        account_id=account_id,
        outcome=body.outcome,
        reason_code=body.reason_code,
        note=body.note,
    )
    return render(service.decide(actor, command))
