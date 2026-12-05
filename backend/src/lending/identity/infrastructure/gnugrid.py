"""GnuGrid CRB as the `NationalIdRegistry` (ID Validation API v1.04, ADR 0029).

GnuGrid relays NIRA's answer. One call to `POST {base}/v1/validate-personal-info` with the NIN,
card number, names and date of birth, after a client-credentials token from
`POST {base}/v1/oauth/token` (kept until shortly before it expires).

GnuGrid answers, inside `validation`:

- `status`: `SUCCESSFUL`, or `FAILED` with an `error_message` (no answer: staff decide).
- `nin_status`: `FOUND` / `NOT FOUND` (some answers use `VALID` / `INVALID`).
- `matching_status`: `YES` / `NO` for the names and date of birth together.
- `card_status`: `VALID`, `INVALID` or `NOT ACTIVE`.

`client_consented` is sent as `Yes`: onboarding refuses to finish without the borrower's
`identity_verification` and `credit_reference_check` consents. Each successful check is billed
by GnuGrid. Any HTTP error, timeout or unexpected body is treated as no answer.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import httpx

from lending.identity.application.ports import RegistryQuery, RegistryUnavailable
from lending.identity.domain.registry_review import RegistryAnswer
from lending.identity.infrastructure.iotec_verify import split_name

# Renew the token this many seconds before GnuGrid says it expires.
TOKEN_MARGIN_S = 60.0
FOUND = {"found", "valid"}
NOT_FOUND = {"notfound", "invalid"}
VALID_CARD = {"valid", "active"}
INVALID_CARD = {"invalid", "notactive", "inactive", "expired", "blocked", "notfound"}


@dataclass(frozen=True, slots=True)
class GnuGridSettings:
    base_url: str  # e.g. https://demo.gnugridcrb.com/api (no trailing slash needed)
    client_id: str
    client_secret: str = ""

    def __repr__(self) -> str:  # never print the secret
        return f"GnuGridSettings(base_url={self.base_url!r}, client_id={self.client_id!r})"


def _word(value: object) -> str:
    return str(value or "").strip().lower().replace(" ", "").replace("_", "")


def _yes_no(value: object) -> bool | None:
    text = _word(value)
    return True if text in {"yes", "true"} else False if text in {"no", "false"} else None


def _message(response: httpx.Response) -> str:
    """GnuGrid's own words for a refusal (e.g. "Unknown search value"), shortened."""
    try:
        data = response.json()
    except ValueError:
        return "no message"
    text = data.get("message") if isinstance(data, dict) else None
    return str(text or "no message")[:160]


def answer_from(validation: dict[str, Any]) -> RegistryAnswer:
    """GnuGrid's `validation` object as a registry answer (raises when GnuGrid has none)."""
    status = _word(validation.get("status"))
    if status != "successful":
        reason = validation.get("error_message") or validation.get("message") or "no reason given"
        raise RegistryUnavailable(f"GnuGrid validation {status or 'without status'}: {reason}")
    reference = str(validation.get("reference") or validation.get("id") or "") or None
    nin = _word(validation.get("nin_status"))
    card = _word(validation.get("card_status"))
    matching = _yes_no(validation.get("matching_status"))
    card_valid = True if card in VALID_CARD else False if card in INVALID_CARD else None
    if nin in NOT_FOUND:
        # The NIN is not on the register, so the details cannot belong together.
        return RegistryAnswer(False, matching, card_valid, reference=reference)
    if nin not in FOUND:
        return RegistryAnswer(None, None, card_valid, reference=reference)
    # GnuGrid gives one flag for the names and date of birth together, like ioTec.
    return RegistryAnswer(matching, matching, card_valid, reference=reference)


class GnuGridRegistry:
    def __init__(
        self,
        settings: GnuGridSettings,
        client: httpx.Client | None = None,
        now: Callable[[], float] = time.monotonic,
    ) -> None:
        self._settings = settings
        self._base = settings.base_url.rstrip("/")
        self._http = client or httpx.Client(timeout=httpx.Timeout(45.0, connect=10.0))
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
            raise RegistryUnavailable(f"GnuGrid token: {type(error).__name__}") from error
        if response.status_code >= 300:
            raise RegistryUnavailable(f"GnuGrid token answered HTTP {response.status_code}")
        data: dict[str, Any] = response.json()
        token = str(data.get("access_token") or "")
        if not token:
            raise RegistryUnavailable("GnuGrid token response had no access_token")
        lifetime = float(data.get("expires_in") or 0)
        self._token = token
        self._token_until = self._now() + max(0.0, lifetime - TOKEN_MARGIN_S)
        return token

    def _token_now(self) -> str:
        if self._token and self._now() < self._token_until:
            return self._token
        return self._fetch_token()

    def _post(self, path: str, body: dict[str, Any]) -> httpx.Response:
        for attempt in (1, 2):
            token = self._token_now()
            headers = {"Accept": "application/json", "Authorization": f"Bearer {token}"}
            try:
                response = self._http.post(f"{self._base}{path}", json=body, headers=headers)
            except httpx.HTTPError as error:
                raise RegistryUnavailable(
                    f"GnuGrid did not answer: {type(error).__name__}"
                ) from error
            if response.status_code == 401 and attempt == 1:
                self._token = None  # expired or revoked early: get a new one once
                continue
            return response
        raise AssertionError("unreachable")

    def check(self, query: RegistryQuery) -> RegistryAnswer:
        given, surname = split_name(query.full_name)
        body = {
            "nin": query.nin,
            "document_id": query.card_number,
            "surname": surname,
            "given_name": given,
            "date_of_birth": query.date_of_birth.isoformat(),
            "client_consented": "Yes",
        }
        response = self._post("/v1/validate-personal-info", body)
        if response.status_code >= 300:
            raise RegistryUnavailable(
                f"GnuGrid validation answered HTTP {response.status_code}: {_message(response)}"
            )
        data: dict[str, Any] = response.json()
        validation = data.get("validation")
        if not isinstance(validation, dict):
            raise RegistryUnavailable("GnuGrid validation response had no validation object")
        return answer_from(validation)
