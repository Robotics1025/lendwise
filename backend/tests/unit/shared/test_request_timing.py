import logging

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.middleware.gzip import GZipMiddleware

from lending.shared.presentation.timing import RequestTimingMiddleware


def _app(slow_ms: float) -> FastAPI:
    app = FastAPI()

    @app.get("/items/{item_id}")
    def item(item_id: str) -> dict[str, str]:
        return {"id": item_id, "padding": "x" * 2000}

    app.add_middleware(GZipMiddleware, minimum_size=1000)
    app.add_middleware(RequestTimingMiddleware, slow_ms=slow_ms)
    return app


def test_every_response_carries_server_timing() -> None:
    response = TestClient(_app(slow_ms=10_000)).get("/items/abc")

    assert response.status_code == 200
    assert response.headers["server-timing"].startswith("app;dur=")


def test_large_json_is_gzip_compressed() -> None:
    response = TestClient(_app(slow_ms=10_000)).get(
        "/items/abc", headers={"Accept-Encoding": "gzip"}
    )

    assert response.headers["content-encoding"] == "gzip"
    assert response.json()["id"] == "abc"


def test_slow_request_logs_route_template_not_ids(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.WARNING, logger="lending.performance"):
        TestClient(_app(slow_ms=0)).get("/items/secret-id-123")

    messages = [r.getMessage() for r in caplog.records]
    assert any("GET /items/{item_id} status=200" in m for m in messages)
    assert not any("secret-id-123" in m for m in messages)
