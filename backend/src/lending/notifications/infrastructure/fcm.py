"""Push notifications through Firebase Cloud Messaging, HTTP v1 API (ADR 0012).

Authenticates as a Google service account: a self-signed RS256 JWT is exchanged for an OAuth
access token (cached until a minute before it expires). The service account comes from
`FCM_SERVICE_ACCOUNT_JSON` (the JSON itself) or `FCM_SERVICE_ACCOUNT_FILE` (a path); it is a
production credential and lives only in the deploying environment.

`send` never raises: a provider answer or a network error becomes a `PushResult`. A token FCM
reports as unregistered (or not a valid registration token) is `TOKEN_INVALID`, so the caller
forgets it.
"""

from __future__ import annotations

import json
import logging
import threading
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import jwt

from lending.notifications.application.ports import PushResult, PushStatus

log = logging.getLogger(__name__)

FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
FCM_ENDPOINT = "https://fcm.googleapis.com/v1/projects/{project}/messages:send"
DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token"
INVALID_TOKEN_CODES = frozenset({"UNREGISTERED"})


@dataclass(frozen=True, slots=True)
class ServiceAccount:
    project_id: str
    client_email: str
    private_key: str
    token_uri: str = DEFAULT_TOKEN_URI

    def __repr__(self) -> str:  # never print the key
        return f"ServiceAccount(project_id={self.project_id!r}, client_email=***)"


def load_service_account(*, json_text: str | None, path: str | None) -> ServiceAccount:
    """Parse a Google service account key, from JSON text or a file. Raises ValueError."""
    if json_text:
        raw = json_text
    elif path:
        raw = Path(path).read_text(encoding="utf-8")
    else:
        raise ValueError("no FCM service account configured")
    try:
        data = json.loads(raw)
        return ServiceAccount(
            project_id=data["project_id"],
            client_email=data["client_email"],
            private_key=data["private_key"],
            token_uri=data.get("token_uri") or DEFAULT_TOKEN_URI,
        )
    except (json.JSONDecodeError, KeyError, TypeError):
        raise ValueError("the FCM service account JSON is not a service account key") from None


class FcmPushSender:
    def __init__(
        self,
        account: ServiceAccount,
        *,
        client: httpx.Client | None = None,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
        timeout_seconds: float = 10.0,
    ) -> None:
        self._account = account
        self._client = client or httpx.Client(timeout=timeout_seconds)
        self._now = now
        self._token: str | None = None
        self._token_expires: datetime = datetime.min.replace(tzinfo=UTC)
        self._lock = threading.Lock()

    def send(self, token: str, title: str, body: str, data: Mapping[str, str]) -> PushResult:
        message = {
            "message": {
                "token": token,
                "notification": {"title": title, "body": body},
                "data": {str(k): str(v) for k, v in data.items()},
                "android": {"priority": "high"},
            }
        }
        try:
            response = self._client.post(
                FCM_ENDPOINT.format(project=self._account.project_id),
                json=message,
                headers={"Authorization": f"Bearer {self._access_token()}"},
            )
        except (httpx.HTTPError, ValueError, jwt.PyJWTError) as error:
            log.warning("FCM send failed: %s", type(error).__name__)
            return PushResult(PushStatus.FAILED, type(error).__name__)
        if response.status_code == 200:
            return PushResult(PushStatus.SENT)
        if response.status_code == 401:
            self._token = None  # refresh next time
        return self._failure(response)

    @staticmethod
    def _failure(response: httpx.Response) -> PushResult:
        try:
            error: Any = response.json().get("error", {})
        except ValueError:
            error = {}
        codes = {d.get("errorCode") for d in error.get("details", []) or [] if isinstance(d, dict)}
        status = str(error.get("status", ""))
        message = str(error.get("message", ""))
        if codes & INVALID_TOKEN_CODES or (
            status == "INVALID_ARGUMENT" and "registration token" in message.lower()
        ):
            return PushResult(PushStatus.TOKEN_INVALID, status or "UNREGISTERED")
        return PushResult(PushStatus.FAILED, f"{response.status_code} {status}".strip())

    def _access_token(self) -> str:
        with self._lock:
            now = self._now()
            if self._token is not None and now < self._token_expires - timedelta(minutes=1):
                return self._token
            issued = int(now.timestamp())
            assertion = jwt.encode(
                {
                    "iss": self._account.client_email,
                    "scope": FCM_SCOPE,
                    "aud": self._account.token_uri,
                    "iat": issued,
                    "exp": issued + 3600,
                },
                self._account.private_key,
                algorithm="RS256",
            )
            response = self._client.post(
                self._account.token_uri,
                data={
                    "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                    "assertion": assertion,
                },
            )
            response.raise_for_status()
            body = response.json()
            self._token = str(body["access_token"])
            self._token_expires = now + timedelta(seconds=int(body.get("expires_in", 3600)))
            return self._token
