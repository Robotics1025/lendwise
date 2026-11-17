"""Every error has one shape: {error, detail} plus `fields` when a field is known (ADR 0022)."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel, ConfigDict, Field

from lending.shared.domain.model import DomainError
from lending.shared.presentation.errors import install_error_handlers


class _Inner(BaseModel):
    model_config = ConfigDict(extra="forbid")
    district: str = Field(max_length=5)


class _Body(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str
    agree: bool
    inner: _Inner


def _client() -> TestClient:
    app = FastAPI()
    install_error_handlers(app)

    @app.post("/things")
    def make(body: _Body) -> dict[str, str]:
        return {"ok": "yes"}

    @app.post("/rule")
    def rule() -> None:
        raise DomainError("district is not a Uganda district", field="profile.district")

    @app.post("/plain-rule")
    def plain_rule() -> None:
        raise DomainError("something is wrong")

    return TestClient(app)


def test_schema_errors_use_the_shared_shape_with_dotted_fields() -> None:
    secret = "SECRET-VALUE-123456"
    response = _client().post(
        "/things",
        json={"agree": "maybe", "inner": {"district": secret}, "extra": secret},
    )
    assert response.status_code == 422
    body = response.json()
    assert body["error"] == "invalid_request"
    assert isinstance(body["detail"], str) and body["detail"]
    fields = {f["field"]: f["message"] for f in body["fields"]}
    assert set(fields) == {"name", "agree", "inner.district", "extra"}
    assert fields["name"] == "This field is required."
    assert fields["extra"] == "This field is not allowed."
    assert fields["inner.district"] == "Use at most 5 characters."
    assert secret not in response.text  # never echoes what was sent


def test_malformed_json_is_an_invalid_request() -> None:
    response = _client().post(
        "/things", content=b'{"name": ', headers={"Content-Type": "application/json"}
    )
    assert response.status_code == 422
    assert response.json()["error"] == "invalid_request"
    assert response.json()["fields"] == [
        {"field": "body", "message": "The request body is not valid JSON."}
    ]


def test_domain_errors_name_their_field_when_known() -> None:
    client = _client()
    body = client.post("/rule").json()
    assert body == {
        "error": "domain_rule_violation",
        "detail": "district is not a Uganda district",
        "fields": [{"field": "profile.district", "message": "district is not a Uganda district"}],
    }
    assert "fields" not in client.post("/plain-rule").json()
