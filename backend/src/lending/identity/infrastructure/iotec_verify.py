"""ioTec Verify as the `NationalIdRegistry` (docs/providers/iotec/verify-v1.openapi.json).

One blocking call to `POST /api/idv/verify-person-information` with the NIN, card number, date
of birth and names. ioTec answers `matchingStatus` ("true"/"false") for the details and name
together, and `cardStatus` ("Valid", or a problem such as "Expired"). Anything else, an
unfinished request, a failed request (for example no credit) or any HTTP error is treated as no
answer, so staff decide. Every call spends real ioTec credit: there is no sandbox.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import httpx

from lending.identity.application.ports import RegistryQuery, RegistryUnavailable
from lending.identity.domain.registry_review import RegistryAnswer

API_URL = "https://verify-api.iotec.io"
VALID_CARD = {"valid", "active"}
INVALID_CARD = {"expired", "invalid", "revoked", "inactive", "cancelled", "suspended", "notfound"}


@dataclass(frozen=True, slots=True)
class IotecVerifySettings:
    client_id: str
    api_key: str


def split_name(full_name: str | None) -> tuple[str, str]:
    """`(given names, surname)`: the last word is taken as the surname."""
    words = (full_name or "").split()
    if not words:
        return "", ""
    return " ".join(words[:-1]), words[-1]


def _flag(value: object) -> bool | None:
    text = str(value).strip().lower()
    return True if text == "true" else False if text == "false" else None


def _card(value: object) -> bool | None:
    text = str(value).strip().lower().replace(" ", "")
    return True if text in VALID_CARD else False if text in INVALID_CARD else None


class IotecVerifyRegistry:
    def __init__(self, settings: IotecVerifySettings, client: httpx.Client | None = None) -> None:
        self._settings = settings
        self._http = client or httpx.Client(timeout=httpx.Timeout(45.0, connect=10.0))

    def check(self, query: RegistryQuery) -> RegistryAnswer:
        given, surname = split_name(query.full_name)
        body = {
            "referenceId": query.reference,
            "nationalId": query.nin,
            "documentId": query.card_number,
            "dateOfBirth": query.date_of_birth.isoformat(),
            "givenNames": given,
            "surname": surname,
            "isBlocking": True,
        }
        headers = {"Client-Id": self._settings.client_id, "X-Api-Key": self._settings.api_key}
        try:
            response = self._http.post(
                f"{API_URL}/api/idv/verify-person-information", json=body, headers=headers
            )
        except httpx.HTTPError as error:
            raise RegistryUnavailable(
                f"ioTec Verify did not answer: {type(error).__name__}"
            ) from error
        if response.status_code >= 300:
            raise RegistryUnavailable(f"ioTec Verify answered HTTP {response.status_code}")
        data: dict[str, Any] = response.json()
        status = str(data.get("status", ""))
        if status == "Failed":
            raise RegistryUnavailable(
                f"ioTec Verify check failed: {data.get('errorCode') or 'no code'}"
            )
        reference = str(data["id"]) if data.get("id") else None
        if status != "Completed":
            return RegistryAnswer(None, None, None, reference=reference)
        match = _flag(data.get("matchingStatus"))
        return RegistryAnswer(
            details_match=match,
            name_match=match,
            card_valid=_card(data.get("cardStatus")),
            reference=reference,
        )
