"""Measure how long each request takes, so slow endpoints show up in the logs.

Every response gets a `Server-Timing: app;dur=<ms>` header (visible in browser dev tools), and
any request slower than `SLOW_REQUEST_MS` (default 1000) is logged as a warning with its method,
route and status. Cloud Run's request log already records total latency; this adds the time
spent inside the app, which tells a slow database or handler apart from a cold start.
"""

from __future__ import annotations

import logging
import os
import time

from starlette.types import ASGIApp, Message, Receive, Scope, Send

logger = logging.getLogger("lending.performance")

DEFAULT_SLOW_REQUEST_MS = 1000.0


def slow_request_threshold_ms() -> float:
    raw = os.environ.get("SLOW_REQUEST_MS", "").strip()
    try:
        return float(raw) if raw else DEFAULT_SLOW_REQUEST_MS
    except ValueError:
        return DEFAULT_SLOW_REQUEST_MS


class RequestTimingMiddleware:
    def __init__(self, app: ASGIApp, *, slow_ms: float | None = None) -> None:
        self._app = app
        self._slow_ms = slow_request_threshold_ms() if slow_ms is None else slow_ms

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return
        start = time.perf_counter()
        status = 0

        async def send_with_timing(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = int(message["status"])
                elapsed_ms = (time.perf_counter() - start) * 1000
                headers = list(message.get("headers", []))
                headers.append((b"server-timing", f"app;dur={elapsed_ms:.1f}".encode()))
                message = {**message, "headers": headers}
            await send(message)

        try:
            await self._app(scope, receive, send_with_timing)
        finally:
            elapsed_ms = (time.perf_counter() - start) * 1000
            if elapsed_ms >= self._slow_ms:
                route = scope.get("route")
                path = getattr(route, "path", None) or scope.get("path", "")
                logger.warning(
                    "slow request %s %s status=%s took %.0f ms",
                    scope.get("method", ""),
                    path,
                    status,
                    elapsed_ms,
                )
