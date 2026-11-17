"""HTTP API for the borrower's profile photo (docs/api/mvp-contract.md "Profile photo",
ADR 0021).

The image is personal data: browsers may keep it only privately and must revalidate it
(`Cache-Control: private, no-cache`), using the `ETag` `"v<version>"`.
"""

from __future__ import annotations

from typing import Annotated, cast

from fastapi import APIRouter, Depends, File, Header, Request, Response, UploadFile
from fastapi import status as http_status
from fastapi.responses import JSONResponse

from lending.identity.application.avatar_service import AvatarContent, AvatarService, AvatarView
from lending.identity.domain.avatar import AVATAR_MAX_BYTES
from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor

me_router = APIRouter(prefix="/v1/me/avatar", tags=["profile-photo"])
staff_router = APIRouter(prefix="/v1/customers", tags=["customers"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
IfNoneMatch = Annotated[str | None, Header(alias="If-None-Match", max_length=256)]
JPEG = {200: {"content": {"image/jpeg": {}}}, 304: {"description": "Not modified"}}


def get_service(request: Request) -> AvatarService:
    return cast(AvatarService, request.app.state.avatar_service)


Service = Annotated[AvatarService, Depends(get_service)]


def image_response(content: AvatarContent, if_none_match: str | None) -> Response:
    etag = f'"v{content.version}"'
    headers = {
        "Cache-Control": "private, no-cache",
        "ETag": etag,
        "X-Content-Type-Options": "nosniff",
    }
    if if_none_match is not None and etag in {t.strip() for t in if_none_match.split(",")}:
        return Response(status_code=http_status.HTTP_304_NOT_MODIFIED, headers=headers)
    return Response(content=content.data, media_type="image/jpeg", headers=headers)


@me_router.put("", response_model=AvatarView)
def upload_avatar(
    file: Annotated[UploadFile, File()], actor: CurrentActor, service: Service
) -> JSONResponse:
    # One byte past the limit is enough to know the file is too large.
    data = file.file.read(AVATAR_MAX_BYTES + 1)
    view = service.upload(actor, data)
    return JSONResponse(content=view.to_dict(), headers={"Cache-Control": "no-store"})


@me_router.get("", response_class=Response, responses=JPEG)  # type: ignore[arg-type]
def my_avatar(actor: CurrentActor, service: Service, if_none_match: IfNoneMatch = None) -> Response:
    return image_response(service.read_mine(actor), if_none_match)


@me_router.delete("", status_code=http_status.HTTP_204_NO_CONTENT, response_class=Response)
def delete_avatar(actor: CurrentActor, service: Service) -> Response:
    service.delete(actor)
    return Response(status_code=http_status.HTTP_204_NO_CONTENT)


@staff_router.get(
    "/{customer_id}/avatar",
    response_class=Response,
    responses=JPEG,  # type: ignore[arg-type]
)
def customer_avatar(
    customer_id: str, actor: CurrentActor, service: Service, if_none_match: IfNoneMatch = None
) -> Response:
    return image_response(service.read_for_staff(actor, customer_id), if_none_match)
