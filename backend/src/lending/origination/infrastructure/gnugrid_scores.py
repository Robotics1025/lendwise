"""GnuGrid CRB credit scores (Credit Score API v1.04).

`POST {base}/v1/credit-enquiries/credit-scores` with the borrower's NIN (`ii_country_id`) and
phone, `entity_type` 0 (individual) and `client_consented: "Yes"`. GnuGrid answers a CRB score
(from lenders' records) and, when a phone is given and the institution subscribes, an MNO score
(from mobile money use). Each part may instead carry `Errors` (e.g. `NO_MATCH` when the bureau
has no file on the person: a real answer, not a failure). Every successful score is billed.

The token is the same client-credentials token as the ID check (identity's `GnuGridRegistry`);
this module keeps its own copy so origination does not import identity internals (ADR 0030).
"""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Any

import httpx

from lending.origination.application.credit_checks import BureauReport, CreditBureauUnavailable
from lending.origination.domain.credit_check import BureauScore

TOKEN_MARGIN_S = 60.0


# The application layer's names, kept short here.
CreditScoreUnavailable = CreditBureauUnavailable
CreditScoreReport = BureauReport


@dataclass(frozen=True, slots=True)
class GnuGridScoreSettings:
    base_url: str
    client_id: str
    client_secret: str = ""

    def __repr__(self) -> str:
        return f"GnuGridScoreSettings(base_url={self.base_url!r}, client_id={self.client_id!r})"


NO_FILE_CODES = {"NO_MATCH", "NO_IDENTIFIERS"}


def _dict(value: object) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _number(value: object) -> Decimal | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        number = Decimal(str(value).strip())
    except (InvalidOperation, ValueError):
        return None
    return number if number.is_finite() else None


def _int(value: object) -> int | None:
    number = _number(value)
    return int(number) if number is not None else None


def _score(source: str, part: dict[str, Any]) -> BureauScore:
    errors = part.get("Errors")
    if isinstance(errors, dict):
        code = str(errors.get("Code") or "").upper()
        message = str(errors.get("Message") or code or "no score")
        if code in NO_FILE_CODES:
            return BureauScore(source, None, None, None, None, None, no_file=True, note=message)
        return BureauScore(source, None, None, None, None, None, note=message)
    scoring = _dict(part.get("Scoring"))
    return BureauScore(
        source=source,
        score=_number(scoring.get("Score")),
        band=str(scoring["Band"]) if scoring.get("Band") else None,
        rating=str(scoring["Rating"]) if scoring.get("Rating") else None,
        default_probability_percent=_number(scoring.get("Probability_of_Default_Percent")),
        period=str(scoring["Period"]) if scoring.get("Period") else None,
    )


def report_from(body: dict[str, Any]) -> CreditScoreReport:
    """GnuGrid's credit-score body as a report (raises when there is no data at all)."""
    if str(body.get("subscription") or "").strip():
        raise CreditScoreUnavailable(f"GnuGrid subscription: {body.get('message') or 'problem'}")
    data = body.get("data")
    if not isinstance(data, dict):
        raise CreditScoreUnavailable(f"GnuGrid credit score had no data: {body.get('message')}")
    enquiry = _dict(data.get("Enquiry"))
    scores = tuple(_score(s, data[s]) for s in ("CRB", "MNO") if isinstance(data.get(s), dict))
    crb = _dict(data.get("CRB"))
    accounts = _dict(crb.get("Credit_Accounts"))
    return CreditScoreReport(
        reference=str(enquiry.get("Reference") or enquiry.get("ID") or "") or None,
        scores=scores,
        open_loans=_int(accounts.get("Open_Accounts")),
        worst_days_in_arrears=_int(accounts.get("Worst_Active_Days_in_arrears")),
    )


class GnuGridCreditScores:
    name = "gnugrid"

    def __init__(
        self,
        settings: GnuGridScoreSettings,
        client: httpx.Client | None = None,
        now: Callable[[], float] = time.monotonic,
    ) -> None:
        self._settings = settings
        self._base = settings.base_url.rstrip("/")
        self._http = client or httpx.Client(timeout=httpx.Timeout(60.0, connect=10.0))
        self._now = now
        self._token: str | None = None
        self._token_until = 0.0

    def _fetch_token(self) -> str:
        body = {
            "grant_type": "client_credentials",
            "client_id": self._settings.client_id,
            "client_secret": self._settings.client_secret,
        }
        try:
            response = self._http.post(
                f"{self._base}/v1/oauth/token", json=body, headers={"Accept": "application/json"}
            )
        except httpx.HTTPError as error:
            raise CreditScoreUnavailable(f"GnuGrid token: {type(error).__name__}") from error
        if response.status_code >= 300:
            raise CreditScoreUnavailable(f"GnuGrid token answered HTTP {response.status_code}")
        data: dict[str, Any] = response.json()
        token = str(data.get("access_token") or "")
        if not token:
            raise CreditScoreUnavailable("GnuGrid token response had no access_token")
        self._token = token
        self._token_until = self._now() + max(
            0.0, float(data.get("expires_in") or 0) - TOKEN_MARGIN_S
        )
        return token

    def score(self, *, nin: str, phone: str | None) -> CreditScoreReport:
        """CRB (and MNO when `phone` is given) scores for an individual by NIN."""
        body: dict[str, Any] = {
            "identifier": nin,
            "identification_type": "ii_country_id",
            "entity_type": 0,
            "client_consented": "Yes",
        }
        if phone:
            body["phone_number"] = phone.lstrip("+")
        for attempt in (1, 2):
            token = (
                self._token
                if self._token and self._now() < self._token_until
                else self._fetch_token()
            )
            headers = {"Accept": "application/json", "Authorization": f"Bearer {token}"}
            try:
                response = self._http.post(
                    f"{self._base}/v1/credit-enquiries/credit-scores", json=body, headers=headers
                )
            except httpx.HTTPError as error:
                raise CreditScoreUnavailable(
                    f"GnuGrid did not answer: {type(error).__name__}"
                ) from error
            if response.status_code == 401 and attempt == 1:
                self._token = None
                continue
            break
        try:
            payload: dict[str, Any] = response.json()
        except ValueError as error:
            raise CreditScoreUnavailable(f"GnuGrid answered HTTP {response.status_code}") from error
        if response.status_code >= 300 and not isinstance(payload.get("data"), dict):
            raise CreditScoreUnavailable(
                f"GnuGrid credit score answered HTTP {response.status_code}: "
                f"{str(payload.get('message') or 'no message')[:160]}"
            )
        return report_from(payload)
