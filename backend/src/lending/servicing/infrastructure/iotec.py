"""ioTec Pay adapter for the `MobileMoney` port (docs/providers/iotec/pay-v1.openapi.json).

Our attempt id is sent as ioTec's `externalId`, so a status check can always find a request,
and asking for a reference ioTec never saw returns 404 (`status` answers None).

ioTec statuses map to ours: `Success` is succeeded; `Failed`, `Rejected`, `Cancelled` and
`RolledBack` are failed; `Pending`, `SentToVendor`, `AwaitingApproval` and `Scheduled` are
pending. Anything else is unknown. A timeout, a 5xx or a refused token raises, which the service
records as unknown and reconciles later (ADR 0004). A 400 means ioTec refused the request, so no
money moved: that is a failure.

Sandbox mode uses ioTec's test currency `ITX` and sends every request to one of ioTec's test
numbers, because the test wallet cannot reach real phones.
"""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

import httpx

from lending.servicing.domain.loan import AttemptStatus
from lending.shared.domain.money import Money

TOKEN_URL = "https://id.iotec.io/connect/token"
API_URL = "https://pay.iotec.io"
# ioTec's documented sandbox number that always succeeds (0111777771).
SANDBOX_NUMBER = "0111777771"

SUCCEEDED = {"Success"}
FAILED = {"Failed", "Rejected", "Cancelled", "RolledBack"}
PENDING = {"Pending", "SentToVendor", "AwaitingApproval", "Scheduled"}


class IotecError(RuntimeError):
    """ioTec gave no usable answer; the outcome is unknown."""


@dataclass(frozen=True, slots=True)
class IotecSettings:
    client_id: str
    client_secret: str
    wallet_id: str
    sandbox: bool
    sandbox_number: str = SANDBOX_NUMBER

    @property
    def currency(self) -> str:
        return "ITX" if self.sandbox else "UGX"


def map_status(raw: object) -> AttemptStatus:
    if raw in SUCCEEDED:
        return AttemptStatus.SUCCEEDED
    if raw in FAILED:
        return AttemptStatus.FAILED
    if raw in PENDING:
        return AttemptStatus.PENDING
    return AttemptStatus.UNKNOWN


def local_number(msisdn: str) -> str:
    """+256772123456 or 256772123456 as 0772123456, the form ioTec's examples use."""
    digits = msisdn.lstrip("+")
    return f"0{digits[3:]}" if digits.startswith("256") and len(digits) == 12 else msisdn


def whole_amount(amount: Money) -> int | float:
    value = amount.amount
    return int(value) if value == value.to_integral_value() else float(value)


class IotecMobileMoney:
    def __init__(
        self,
        settings: IotecSettings,
        client: httpx.Client | None = None,
        clock: Any = time.monotonic,
    ) -> None:
        self._settings = settings
        self._http = client or httpx.Client(timeout=httpx.Timeout(20.0, connect=10.0))
        self._clock = clock
        self._lock = threading.Lock()
        self._token: str | None = None
        self._token_until = 0.0

    # --- MobileMoney port ------------------------------------------------------------------

    def send(self, reference: str, msisdn: str, amount: Money) -> AttemptStatus:
        body = {
            "category": "MobileMoney",
            "currency": self._settings.currency,
            "walletId": self._settings.wallet_id,
            "externalId": reference,
            "payee": self._payee(msisdn),
            "amount": whole_amount(amount),
            "payerNote": "LendWise loan",
            "payeeNote": "LendWise loan",
        }
        return self._submit("/api/disbursements/disburse", body)

    def collect(self, reference: str, msisdn: str, amount: Money) -> AttemptStatus:
        body = {
            "category": "MobileMoney",
            "currency": self._settings.currency,
            "walletId": self._settings.wallet_id,
            "externalId": reference,
            "payer": self._payee(msisdn),
            "amount": whole_amount(amount),
            "payerNote": "LendWise loan repayment",
            "payeeNote": "LendWise loan repayment",
            "transactionChargesCategory": "ChargeWallet",
        }
        return self._submit("/api/collections/collect", body)

    def status(self, reference: str, kind: str = "payout") -> AttemptStatus | None:
        path = "disbursements" if kind == "payout" else "collections"
        response = self._request("GET", f"/api/{path}/external-id/{reference}")
        if response.status_code == 404:
            return None
        self._raise_for_unknown(response)
        return map_status(response.json().get("status"))

    def wallet_balance(self) -> tuple[str, Decimal]:
        """The wallet's currency (ITX in sandbox) and available balance."""
        response = self._request("GET", f"/api/wallet-balance/{self._settings.wallet_id}")
        self._raise_for_unknown(response)
        data = response.json()
        return str(data["currency"]), Decimal(str(data["availableBalance"]))

    # --- Internals -------------------------------------------------------------------------

    def _payee(self, msisdn: str) -> str:
        return self._settings.sandbox_number if self._settings.sandbox else local_number(msisdn)

    def _submit(self, path: str, body: dict[str, Any]) -> AttemptStatus:
        response = self._request("POST", path, json=body)
        if response.status_code == 400:
            return AttemptStatus.FAILED  # refused before any money moved
        self._raise_for_unknown(response)
        return map_status(response.json().get("status"))

    @staticmethod
    def _raise_for_unknown(response: httpx.Response) -> None:
        if response.status_code >= 300:
            raise IotecError(f"ioTec answered HTTP {response.status_code}")

    def _request(self, method: str, path: str, **kwargs: Any) -> httpx.Response:
        try:
            response = self._http.request(
                method, f"{API_URL}{path}", headers=self._auth(), **kwargs
            )
            if response.status_code == 401:
                self._forget_token()
                response = self._http.request(
                    method, f"{API_URL}{path}", headers=self._auth(), **kwargs
                )
        except httpx.HTTPError as error:
            raise IotecError(f"ioTec did not answer: {type(error).__name__}") from error
        return response

    def _auth(self) -> dict[str, str]:
        with self._lock:
            if self._token is None or self._clock() >= self._token_until:
                self._fetch_token()
            return {"Authorization": f"Bearer {self._token}"}

    def _forget_token(self) -> None:
        with self._lock:
            self._token = None

    def _fetch_token(self) -> None:
        response = self._http.post(
            TOKEN_URL,
            data={
                "client_id": self._settings.client_id,
                "client_secret": self._settings.client_secret,
                "grant_type": "client_credentials",
            },
        )
        if response.status_code != 200:
            raise IotecError(f"ioTec refused the credentials (HTTP {response.status_code})")
        data = response.json()
        self._token = str(data["access_token"])
        # Renew 30 seconds early so a request never carries an expiring token.
        self._token_until = self._clock() + max(int(data.get("expires_in", 300)) - 30, 30)
