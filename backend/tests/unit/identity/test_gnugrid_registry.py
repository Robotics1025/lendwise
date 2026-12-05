"""GnuGrid CRB as the national ID registry, against a mock HTTP transport (no network, no keys)."""

from __future__ import annotations

import json
from datetime import date
from typing import Any

import httpx
import pytest

from lending.identity.application.ports import RegistryQuery, RegistryUnavailable
from lending.identity.infrastructure.gnugrid import GnuGridRegistry, GnuGridSettings

QUERY = RegistryQuery(
    "acc-1", "CF90012345678A", "012345678", date(1990, 5, 17), "Amina Nakato Grace"
)
SETTINGS = GnuGridSettings("https://crb.example/api/", client_id="id-x", client_secret="secret-x")
TOKEN = {"token_type": "Bearer", "expires_in": 7200, "access_token": "tok-1"}


def ok(**validation: Any) -> dict[str, Any]:
    return {
        "message": "submitted",
        "status": 200,
        "validation": {"status": "SUCCESSFUL", **validation},
    }


class Fake:
    """Answers the token call and then each validation from `answers` in turn."""

    def __init__(
        self, *answers: tuple[int, dict[str, Any]], token: tuple[int, dict[str, Any]] = (200, TOKEN)
    ) -> None:
        self.answers = list(answers)
        self.token = token
        self.seen: list[httpx.Request] = []
        self.clock = 1000.0

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.seen.append(request)
        if request.url.path.endswith("/oauth/token"):
            return httpx.Response(self.token[0], json=self.token[1])
        status, body = self.answers.pop(0)
        return httpx.Response(status, json=body)

    def registry(self) -> GnuGridRegistry:
        return GnuGridRegistry(
            SETTINGS,
            client=httpx.Client(transport=httpx.MockTransport(self)),
            now=lambda: self.clock,
        )


def test_gets_a_token_then_sends_the_details_with_consent() -> None:
    fake = Fake(
        (200, ok(nin_status="FOUND", matching_status="YES", card_status="VALID", reference="NIN1"))
    )
    answer = fake.registry().check(QUERY)
    token, check = fake.seen
    assert token.url == "https://crb.example/api/v1/oauth/token"
    assert json.loads(token.content) == {
        "grant_type": "client_credentials",
        "client_id": "id-x",
        "client_secret": "secret-x",
    }
    assert check.url == "https://crb.example/api/v1/validate-personal-info"
    assert check.headers["Authorization"] == "Bearer tok-1"
    body = json.loads(check.content)
    assert body == {
        "nin": "CF90012345678A",
        "document_id": "012345678",
        "surname": "Grace",
        "given_name": "Amina Nakato",
        "date_of_birth": "1990-05-17",
        "client_consented": "Yes",
    }
    assert (answer.details_match, answer.name_match, answer.card_valid) == (True, True, True)
    assert answer.reference == "NIN1"


def test_reuses_the_token_until_it_nearly_expires() -> None:
    match = (200, ok(nin_status="FOUND", matching_status="YES", card_status="VALID"))
    fake = Fake(match, match, match)
    reg = fake.registry()
    reg.check(QUERY)
    reg.check(QUERY)
    assert sum(r.url.path.endswith("/oauth/token") for r in fake.seen) == 1
    fake.clock += 7200 - 30  # inside the renewal margin
    reg.check(QUERY)
    assert sum(r.url.path.endswith("/oauth/token") for r in fake.seen) == 2


def test_a_revoked_token_is_renewed_once() -> None:
    fake = Fake(
        (401, {"message": "Unauthenticated."}),
        (200, ok(nin_status="FOUND", matching_status="YES", card_status="VALID")),
    )
    answer = fake.registry().check(QUERY)
    assert answer.details_match is True
    assert sum(r.url.path.endswith("/oauth/token") for r in fake.seen) == 2


def test_name_mismatch_and_a_card_that_is_not_active() -> None:
    fake = Fake((200, ok(nin_status="FOUND", matching_status="NO", card_status="NOT ACTIVE")))
    answer = fake.registry().check(QUERY)
    assert (answer.details_match, answer.name_match, answer.card_valid) == (False, False, False)


def test_a_nin_not_on_the_register() -> None:
    fake = Fake((200, ok(nin_status="NOT FOUND", card_status="INVALID")))
    answer = fake.registry().check(QUERY)
    assert answer.details_match is False and answer.card_valid is False


def test_unknown_words_leave_it_to_staff() -> None:
    fake = Fake((200, ok(nin_status="PENDING", matching_status="MAYBE", card_status="?")))
    answer = fake.registry().check(QUERY)
    assert (answer.details_match, answer.name_match, answer.card_valid) == (None, None, None)


@pytest.mark.parametrize(
    "fake",
    [
        Fake(
            (
                200,
                {
                    "status": 200,
                    "validation": {"status": "FAILED", "error_message": "Authentication Problem"},
                },
            )
        ),
        Fake((500, {"status": "error"})),
        Fake((200, {"status": 200})),
        Fake(token=(401, {"error": "invalid_client"})),
    ],
    ids=["failed", "server-error", "no-validation", "bad-keys"],
)
def test_no_answer_means_staff_decide(fake: Fake) -> None:
    with pytest.raises(RegistryUnavailable):
        fake.registry().check(QUERY)


def test_the_secret_never_shows_in_repr() -> None:
    assert "secret-x" not in repr(SETTINGS)
