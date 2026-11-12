"""Africa's Talking adapter for the `SmsSender` port (Uganda SMS).

The username `sandbox` sends to the sandbox, where messages appear in Africa's Talking's
simulator and are never delivered; any other username sends live messages. A message counts as
handed over only when the API accepts it for the recipient (status `Success`, code 100 to 102);
anything else raises, so the notifier records the SMS as failed. Errors never include the key.
"""

from __future__ import annotations

from dataclasses import dataclass

import httpx

SANDBOX_URL = "https://api.sandbox.africastalking.com/version1/messaging"
LIVE_URL = "https://api.africastalking.com/version1/messaging"
ACCEPTED_CODES = {100, 101, 102}  # processed, sent, queued


class AfricasTalkingError(RuntimeError):
    """Africa's Talking did not accept the message."""


@dataclass(frozen=True, slots=True)
class AfricasTalkingSettings:
    username: str
    api_key: str
    sender_id: str | None = None  # an approved alphanumeric sender name, live only

    @property
    def sandbox(self) -> bool:
        return self.username == "sandbox"

    def __repr__(self) -> str:  # never print the key
        return f"AfricasTalkingSettings(username={self.username!r}, sender_id={self.sender_id!r})"


class AfricasTalkingSms:
    def __init__(
        self, settings: AfricasTalkingSettings, client: httpx.Client | None = None
    ) -> None:
        self._settings = settings
        self._http = client or httpx.Client(timeout=httpx.Timeout(20.0, connect=10.0))

    def send(self, phone: str, text: str) -> None:
        form = {"username": self._settings.username, "to": phone, "message": text}
        if self._settings.sender_id and not self._settings.sandbox:
            form["from"] = self._settings.sender_id
        url = SANDBOX_URL if self._settings.sandbox else LIVE_URL
        try:
            response = self._http.post(
                url,
                data=form,
                headers={"apiKey": self._settings.api_key, "Accept": "application/json"},
            )
        except httpx.HTTPError as error:
            raise AfricasTalkingError(
                f"Africa's Talking did not answer: {type(error).__name__}"
            ) from None
        if response.status_code >= 300:
            raise AfricasTalkingError(f"Africa's Talking answered HTTP {response.status_code}")
        try:
            recipients = response.json()["SMSMessageData"]["Recipients"]
            first = recipients[0]
        except (ValueError, KeyError, IndexError, TypeError):
            raise AfricasTalkingError("Africa's Talking accepted no recipient") from None
        if first.get("statusCode") not in ACCEPTED_CODES:
            raise AfricasTalkingError(
                f"Africa's Talking refused the message: {first.get('status')}"
            )
