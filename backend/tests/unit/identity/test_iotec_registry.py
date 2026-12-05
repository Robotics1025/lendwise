"""ioTec Verify as the national ID registry, against a mock HTTP transport (no network, no keys)."""

from __future__ import annotations

import json
from datetime import date
from typing import Any

import httpx
import pytest

from lending.identity.application.ports import RegistryQuery, RegistryUnavailable
from lending.identity.infrastructure.iotec_verify import (
    IotecVerifyRegistry,
    IotecVerifySettings,
    split_name,
)

QUERY = RegistryQuery(
    "acc-1", "CF90012345678A", "012345678", date(1990, 5, 17), "Amina Nakato Grace"
)
SETTINGS = IotecVerifySettings(client_id="client-x", api_key="key-x")


def registry(status: int, body: dict[str, Any]) -> tuple[IotecVerifyRegistry, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(status, json=body)

    client = httpx.Client(transport=httpx.MockTransport(answer))
    return IotecVerifyRegistry(SETTINGS, client=client), seen


def test_request_carries_the_keys_and_the_details() -> None:
    reg, seen = registry(
        200, {"id": "r1", "status": "Completed", "matchingStatus": "true", "cardStatus": "Valid"}
    )
    reg.check(QUERY)
    request = seen[0]
    assert request.url == "https://verify-api.iotec.io/api/idv/verify-person-information"
    assert request.headers["Client-Id"] == "client-x" and request.headers["X-Api-Key"] == "key-x"
    body = json.loads(request.content)
    assert body["nationalId"] == "CF90012345678A" and body["documentId"] == "012345678"
    assert body["dateOfBirth"] == "1990-05-17" and body["isBlocking"] is True
    assert (body["givenNames"], body["surname"]) == ("Amina Nakato", "Grace")
    assert body["referenceId"] == "acc-1"


def test_a_completed_match_on_a_valid_card() -> None:
    reg, _ = registry(
        200, {"id": "r1", "status": "Completed", "matchingStatus": "true", "cardStatus": "Valid"}
    )
    answer = reg.check(QUERY)
    assert (answer.details_match, answer.name_match, answer.card_valid) == (True, True, True)
    assert answer.reference == "r1"


def test_a_mismatch_and_an_expired_card() -> None:
    reg, _ = registry(
        200, {"status": "Completed", "matchingStatus": "false", "cardStatus": "Expired"}
    )
    answer = reg.check(QUERY)
    assert (answer.details_match, answer.card_valid) == (False, False)


@pytest.mark.parametrize(
    "body",
    [{"status": "Pending"}, {"status": "Completed", "matchingStatus": "maybe", "cardStatus": "?"}],
)
def test_unfinished_or_unclear_answers_are_unknown(body: dict[str, Any]) -> None:
    reg, _ = registry(200, body)
    answer = reg.check(QUERY)
    assert (answer.details_match, answer.name_match, answer.card_valid) == (None, None, None)


@pytest.mark.parametrize("status", [401, 402, 500, 503])
def test_errors_mean_no_answer(status: int) -> None:
    reg, _ = registry(status, {})
    with pytest.raises(RegistryUnavailable):
        reg.check(QUERY)


def test_a_failed_check_is_no_answer() -> None:
    reg, _ = registry(200, {"status": "Failed", "errorMessage": "insufficient balance"})
    with pytest.raises(RegistryUnavailable):
        reg.check(QUERY)


def test_a_timeout_is_no_answer() -> None:
    def slow(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    reg = IotecVerifyRegistry(SETTINGS, client=httpx.Client(transport=httpx.MockTransport(slow)))
    with pytest.raises(RegistryUnavailable):
        reg.check(QUERY)


def test_names_split_into_given_names_and_surname() -> None:
    assert split_name("Amina Nakato") == ("Amina", "Nakato")
    assert split_name("Nakato") == ("", "Nakato")
    assert split_name(None) == ("", "")
