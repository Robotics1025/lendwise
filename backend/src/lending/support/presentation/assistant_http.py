"""HTTP API for the borrower support assistant."""

from __future__ import annotations

from typing import Annotated, cast

from fastapi import APIRouter, Depends, Header, Request
from fastapi import status as http_status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from lending.shared.application.security import Actor
from lending.shared.presentation.auth import current_actor
from lending.support.application.assistant_service import AssistantService

router = APIRouter(prefix="/v1/me/assistant", tags=["assistant"])

CurrentActor = Annotated[Actor, Depends(current_actor)]
OptionalIdempotencyKey = Annotated[
    str | None, Header(alias="Idempotency-Key", min_length=8, max_length=128)
]
NO_STORE = {"Cache-Control": "no-store"}


def get_service(request: Request) -> AssistantService:
    return cast(AssistantService, request.app.state.assistant_service)


Service = Annotated[AssistantService, Depends(get_service)]


class SendMessageBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    conversation_id: str | None = None
    text: str = Field(default="", max_length=1000)


@router.post("/messages", status_code=http_status.HTTP_200_OK)
def send_message(
    body: SendMessageBody,
    actor: CurrentActor,
    service: Service,
    key: OptionalIdempotencyKey = None,
) -> JSONResponse:
    conv_id, reply_msg, topic = service.send_message(
        actor,
        conversation_id=body.conversation_id,
        text=body.text,
    )
    content = {
        "conversation_id": conv_id,
        "topic": topic,
        "reply": reply_msg.to_dict(),
    }
    return JSONResponse(status_code=http_status.HTTP_200_OK, content=content, headers=NO_STORE)


@router.get("/conversations/{conversation_id}", status_code=http_status.HTTP_200_OK)
def get_conversation(
    conversation_id: str,
    actor: CurrentActor,
    service: Service,
) -> JSONResponse:
    messages = service.get_conversation(actor, conversation_id)
    content = {
        "messages": [m.to_dict() for m in messages],
    }
    return JSONResponse(status_code=http_status.HTTP_200_OK, content=content, headers=NO_STORE)
