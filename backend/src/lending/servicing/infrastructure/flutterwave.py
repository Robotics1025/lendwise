"""Flutterwave v3 adapter for the `MobileMoney` port (Uganda mobile money).

Payouts are transfers to `account_bank` "MPS" (Uganda mobile money) with our attempt id as the
transfer `reference`; collections are `mobile_money_uganda` charges with our attempt id as
`tx_ref`. Status checks look them up by those references.

- Transfers: `SUCCESSFUL` is succeeded, `FAILED` failed, `NEW` and `PENDING` pending. A reference
  Flutterwave never saw lists no transfer, so `status` answers None and the service resends it
  with the same reference.
- Collections: a charge has no transaction until the borrower approves it, so "not found" means
  still waiting (pending), never None: sending a second charge would prompt the borrower twice.
  `successful` is succeeded, `failed` failed, anything else pending.
- A timeout, a 5xx or a refused key raises, which the service records as unknown (ADR 0004). A
  4xx answer to a new request means Flutterwave refused it before money moved: failed.

Flutterwave requires an email on charges. `customer_email` is a fixed LendWise address, so no
borrower's personal email is shared.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import httpx

from lending.servicing.domain.loan import AttemptStatus
from lending.shared.domain.money import Money

API_URL = "https://api.flutterwave.com/v3"

# Uganda mobile prefixes after +256. Others are not mobile money numbers Flutterwave serves.
AIRTEL = ("70", "74", "75")
MTN = ("76", "77", "78", "79", "39")


class FlutterwaveError(RuntimeError):
    """Flutterwave gave no usable answer; the outcome is unknown."""


@dataclass(frozen=True, slots=True)
class FlutterwaveSettings:
    secret_key: str
    customer_email: str
    test_mode: bool

    def __post_init__(self) -> None:
        is_test_key = "_TEST" in self.secret_key
        if is_test_key != self.test_mode:
            raise ValueError("the Flutterwave key does not match the configured mode")


def network_for(msisdn: str) -> str | None:
    digits = msisdn.lstrip("+")
    if not (digits.startswith("256") and len(digits) == 12):
        return None
    prefix = digits[3:5]
    if prefix in AIRTEL:
        return "AIRTEL"
    if prefix in MTN:
        return "MTN"
    return None


def transfer_status(raw: object) -> AttemptStatus:
    value = str(raw).upper()
    if value == "SUCCESSFUL":
        return AttemptStatus.SUCCEEDED
    if value == "FAILED":
        return AttemptStatus.FAILED
    if value in ("NEW", "PENDING"):
        return AttemptStatus.PENDING
    return AttemptStatus.UNKNOWN


def charge_status(raw: object) -> AttemptStatus:
    value = str(raw).lower()
    if value == "successful":
        return AttemptStatus.SUCCEEDED
    if value == "failed":
        return AttemptStatus.FAILED
    return AttemptStatus.PENDING


def whole_amount(amount: Money) -> int | float:
    value = amount.amount
    return int(value) if value == value.to_integral_value() else float(value)


class FlutterwaveMobileMoney:
    def __init__(self, settings: FlutterwaveSettings, client: httpx.Client | None = None) -> None:
        self._settings = settings
        self._http = client or httpx.Client(timeout=httpx.Timeout(30.0, connect=10.0))

    # --- MobileMoney port ------------------------------------------------------------------

    def send(self, reference: str, msisdn: str, amount: Money) -> AttemptStatus:
        if network_for(msisdn) is None:
            return AttemptStatus.FAILED
        response = self._call(
            "POST",
            "/transfers",
            json={
                "account_bank": "MPS",
                "account_number": msisdn.lstrip("+"),
                "amount": whole_amount(amount),
                "currency": amount.currency,
                "reference": reference,
                "narration": "LendWise loan",
                "beneficiary_name": "LendWise borrower",
            },
        )
        if 400 <= response.status_code < 500:
            return AttemptStatus.FAILED
        self._raise_for_unknown(response)
        return transfer_status((response.json().get("data") or {}).get("status"))

    def collect(self, reference: str, msisdn: str, amount: Money) -> AttemptStatus:
        network = network_for(msisdn)
        if network is None:
            return AttemptStatus.FAILED
        response = self._call(
            "POST",
            "/charges",
            params={"type": "mobile_money_uganda"},
            json={
                "tx_ref": reference,
                "amount": whole_amount(amount),
                "currency": amount.currency,
                "phone_number": msisdn.lstrip("+"),
                "network": network,
                "email": self._settings.customer_email,
            },
        )
        if 400 <= response.status_code < 500:
            return AttemptStatus.FAILED
        self._raise_for_unknown(response)
        data = response.json().get("data") or {}
        return charge_status(data.get("status", "pending"))

    def status(self, reference: str, kind: str = "payout") -> AttemptStatus | None:
        return self._transfer(reference) if kind == "payout" else self._charge(reference)

    # --- Internals -------------------------------------------------------------------------

    def _transfer(self, reference: str) -> AttemptStatus | None:
        response = self._call("GET", "/transfers", params={"reference": reference})
        self._raise_for_unknown(response)
        found = response.json().get("data") or []
        return transfer_status(found[0].get("status")) if found else None

    def _charge(self, reference: str) -> AttemptStatus:
        response = self._call(
            "GET", "/transactions/verify_by_reference", params={"tx_ref": reference}
        )
        if response.status_code in (400, 404):
            return AttemptStatus.PENDING  # not approved yet, so no transaction exists
        self._raise_for_unknown(response)
        return charge_status((response.json().get("data") or {}).get("status"))

    @staticmethod
    def _raise_for_unknown(response: httpx.Response) -> None:
        if response.status_code >= 300:
            raise FlutterwaveError(f"Flutterwave answered HTTP {response.status_code}")

    def _call(self, method: str, path: str, **kwargs: Any) -> httpx.Response:
        headers = {"Authorization": f"Bearer {self._settings.secret_key}"}
        try:
            response = self._http.request(method, f"{API_URL}{path}", headers=headers, **kwargs)
        except httpx.HTTPError as error:
            raise FlutterwaveError(f"Flutterwave did not answer: {type(error).__name__}") from error
        if response.status_code == 401:
            raise FlutterwaveError("Flutterwave refused the key (HTTP 401)")
        return response
