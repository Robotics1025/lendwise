"""Payment methods over HTTP (docs/api/mvp-contract.md "Payment methods", ADR 0015)."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from datetime import timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from lending.identity.application.ports import UnitOfWork
from lending.identity.infrastructure.mail import InMemoryEmailSender
from lending.origination.domain.loan_application import ProductTerms
from tests.support import FixedClock

from .test_http import build_client
from .test_phone_sign_in_http import PIN, Phones

URL = "/v1/me/payment-methods"
PHONE = "+256772123456"
STAFF = {"X-Dev-Actor-Id": "ops-1", "X-Dev-Actor-Roles": "operations"}


@pytest.fixture
def client(
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
    mailbox: InMemoryEmailSender,
    personal_loan_v1: ProductTerms,
) -> Iterator[TestClient]:
    with build_client(
        identity_uow, clock, mailbox, personal_loan_v1, None, Phones()
    ) as test_client:
        yield test_client


def headers_for(client: TestClient, phone: str = PHONE) -> dict[str, str]:
    response = client.post("/v1/auth/phone", json={"id_token": phone, "pin": PIN})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}


def add(client: TestClient, headers: dict[str, str], **body: Any) -> Any:
    return client.post(URL, json={"kind": "mobile_money", **body}, headers=headers)


def test_the_sign_in_number_is_listed_as_the_primary_payout_number(client: TestClient) -> None:
    response = client.get(URL, headers=headers_for(client))
    assert response.status_code == 200, response.text
    assert response.json() == [
        {
            "id": "primary",
            "kind": "mobile_money",
            "msisdn": PHONE,
            "network": "MTN",
            "label": None,
            "primary": True,
            "payouts": True,
            "created_at": None,
        }
    ]


def test_add_list_and_remove_a_number(client: TestClient, clock: FixedClock) -> None:
    me = headers_for(client)
    created = add(client, me, msisdn="0701000123", label="Mum")
    assert created.status_code == 201, created.text
    item = created.json()
    assert item["msisdn"] == "+256701000123" and item["network"] == "AIRTEL"
    assert item["label"] == "Mum" and item["kind"] == "mobile_money"
    assert item["primary"] is False and item["payouts"] is False
    assert item["created_at"].endswith("+00:00")
    clock.current += timedelta(minutes=1)
    no_label = add(client, me, msisdn="256782000123")
    assert no_label.status_code == 201 and no_label.json()["label"] is None

    listed = client.get(URL, headers=me).json()
    assert [m["id"] for m in listed] == ["primary", item["id"], no_label.json()["id"]]

    assert client.delete(f"{URL}/{item['id']}", headers=me).status_code == 204
    assert [m["id"] for m in client.get(URL, headers=me).json()] == [
        "primary",
        no_label.json()["id"],
    ]


def test_refusals(client: TestClient) -> None:
    me = headers_for(client)
    other_network = add(client, me, msisdn="0712000123")
    assert other_network.status_code == 422
    assert "only MTN and Airtel mobile money numbers are supported" in other_network.text
    assert add(client, me, msisdn="12").status_code == 422
    assert add(client, me, msisdn="0782000123", label="x" * 41).status_code == 422
    assert (
        client.post(URL, json={"kind": "card", "msisdn": "0782000123"}, headers=me).status_code
        == 422
    )
    assert client.post(URL, json={"msisdn": "0782000123"}, headers=me).status_code == 422
    assert add(client, me, msisdn="0772123456").status_code == 409  # the primary number
    assert add(client, me, msisdn="0782000123").status_code == 201
    assert add(client, me, msisdn="+256782000123").status_code == 409
    for n in range(4):
        assert add(client, me, msisdn=f"070100012{n}").status_code == 201
    assert add(client, me, msisdn="0701000129").status_code == 409


def test_delete_primary_unknown_and_someone_elses(client: TestClient) -> None:
    me = headers_for(client)
    theirs = add(client, headers_for(client, "+256701999888"), msisdn="0782000123").json()
    assert client.delete(f"{URL}/primary", headers=me).status_code == 409
    assert client.delete(f"{URL}/{theirs['id']}", headers=me).status_code == 404
    assert client.delete(f"{URL}/not-an-id", headers=me).status_code == 404
    assert (
        client.delete(f"{URL}/00000000-0000-4000-8000-000000000000", headers=me).status_code == 404
    )


def test_payment_methods_need_a_borrower_session(client: TestClient) -> None:
    assert client.get(URL).status_code == 401
    assert (
        client.post(URL, json={"kind": "mobile_money", "msisdn": "0782000123"}).status_code == 401
    )
    assert client.delete(f"{URL}/primary").status_code == 401
    assert client.get(URL, headers=STAFF).status_code == 403
    assert add(client, STAFF, msisdn="0782000123").status_code == 403
    assert client.delete(f"{URL}/primary", headers=STAFF).status_code == 403
