"""GnuGrid credit scores against a mock HTTP transport (no network, no keys)."""

from __future__ import annotations

import json
from decimal import Decimal
from typing import Any

import httpx
import pytest

from lending.origination.infrastructure.gnugrid_scores import (
    CreditScoreUnavailable,
    GnuGridCreditScores,
    GnuGridScoreSettings,
)

SETTINGS = GnuGridScoreSettings("https://crb.example/api", client_id="id-x", client_secret="s-x")
TOKEN = {"token_type": "Bearer", "expires_in": 7200, "access_token": "tok-1"}
SCORES = {
    "message": "success",
    "status": 200,
    "data": {
        "Enquiry": {"ID": "e1", "Reference": "JZEX", "Identifier": "CM00000009ABCD"},
        "CRB": {
            "Scoring": {
                "Period": "2023-11",
                "Score": 722,
                "Band": "AAA",
                "Rating": "Excellent",
                "Probability_of_Default_Percent": 6.25,
            },
            "Credit_Accounts": {"Open_Accounts": 2, "Worst_Active_Days_in_arrears": 5},
        },
        "MNO": {"Errors": {"Code": "NO_MATCH", "Message": "USER WITH IDENTIFIER NOT FOUND"}},
    },
}


def service(status: int, body: dict[str, Any]) -> tuple[GnuGridCreditScores, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if request.url.path.endswith("/oauth/token"):
            return httpx.Response(200, json=TOKEN)
        return httpx.Response(status, json=body)

    client = httpx.Client(transport=httpx.MockTransport(answer))
    return GnuGridCreditScores(SETTINGS, client=client, now=lambda: 0.0), seen


def test_asks_by_nin_and_phone_and_reads_both_scores() -> None:
    svc, seen = service(200, SCORES)
    report = svc.score(nin="CM00000009ABCD", phone="+256700000086")
    request = seen[1]
    assert request.url == "https://crb.example/api/v1/credit-enquiries/credit-scores"
    assert json.loads(request.content) == {
        "identifier": "CM00000009ABCD",
        "identification_type": "ii_country_id",
        "entity_type": 0,
        "client_consented": "Yes",
        "phone_number": "256700000086",
    }
    crb, mno = report.scores
    assert (crb.source, crb.score, crb.band, crb.rating) == (
        "CRB",
        Decimal(722),
        "AAA",
        "Excellent",
    )
    assert crb.default_probability_percent == Decimal("6.25")
    assert mno.source == "MNO" and mno.no_file and mno.score is None
    assert (
        report.reference == "JZEX" and report.open_loans == 2 and report.worst_days_in_arrears == 5
    )


@pytest.mark.parametrize(
    ("status", "body"),
    [
        (200, {"subscription": "INSUFFICIENT", "message": "insufficient funds"}),
        (500, {"status": "error", "message": "boom"}),
        (404, {"message": "Unknown search value. Use test search value", "status": 404}),
    ],
)
def test_no_usable_answer(status: int, body: dict[str, Any]) -> None:
    svc, _ = service(status, body)
    with pytest.raises(CreditScoreUnavailable):
        svc.score(nin="CM00000009ABCD", phone=None)


def test_secret_not_in_repr() -> None:
    assert "s-x" not in repr(SETTINGS)
