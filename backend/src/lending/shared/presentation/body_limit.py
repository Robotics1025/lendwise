"""Refuse oversized request bodies on upload routes before anything parses them (ADR 0022).

A multipart parser spools a whole body to disk before a route sees the file, so the route's own
size check comes too late to protect the server. This ASGI middleware reads at most `limit`
bytes of a matching request and answers `413 {error: "file_too_large"}` past that.
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from typing import Any

from starlette.types import ASGIApp, Message, Receive, Scope, Send

UPLOAD_BODY_LIMIT = 6 * 1024 * 1024  # a 5 MB document plus multipart overhead


class BodyLimitMiddleware:
    def __init__(
        self, app: ASGIApp, *, path_prefixes: Sequence[str], limit: int = UPLOAD_BODY_LIMIT
    ) -> None:
        self._app = app
        self._prefixes = tuple(path_prefixes)
        self._limit = limit

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not str(scope.get("path", "")).startswith(self._prefixes):
            await self._app(scope, receive, send)
            return
        declared = _content_length(scope)
        if declared is not None and declared > self._limit:
            await _too_large(send, self._limit)
            return
        # Read the body (bounded), then replay it to the app.
        chunks: list[bytes] = []
        size = 0
        more = True
        while more:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            body = message.get("body", b"")
            size += len(body)
            if size > self._limit:
                await _too_large(send, self._limit)
                return
            chunks.append(body)
            more = bool(message.get("more_body", False))
        replayed = False

        async def replay() -> Message:
            nonlocal replayed
            if replayed:
                return await receive()
            replayed = True
            return {"type": "http.request", "body": b"".join(chunks), "more_body": False}

        await self._app(scope, replay, send)


def _content_length(scope: Scope) -> int | None:
    headers: list[tuple[bytes, bytes]] = scope.get("headers", [])
    for name, value in headers:
        if name == b"content-length":
            try:
                return int(value)
            except ValueError:
                return None
    return None


async def _too_large(send: Send, limit: int) -> None:
    content: dict[str, Any] = {
        "error": "file_too_large",
        "detail": f"Files may be at most {limit // (1024 * 1024) - 1} MB.",
    }
    body = json.dumps(content).encode()
    await send(
        {
            "type": "http.response.start",
            "status": 413,
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(body)).encode()),
                (b"connection", b"close"),
            ],
        }
    )
    await send({"type": "http.response.body", "body": body})
