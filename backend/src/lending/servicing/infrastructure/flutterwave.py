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

Card repayments use Flutterwave Standard, the hosted checkout (`FlutterwaveCardCheckout`,
ADR 0017), so card numbers never reach LendWise.

Flutterwave requires an email on charges and checkouts. `customer_email` is a fixed LendWise
address, so no borrower's personal email is shared.
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Any

import httpx

from lending.servicing.application.ports import CardCustomer, CheckoutRefused
from lending.servicing.domain.loan import AttemptStatus
from lending.shared.domain.mobile_money import network_for
from lending.shared.domain.money import InvalidMoney, Money

API_URL = "https://api.flutterwave.com/v3"
logger = logging.getLogger(__name__)


def _safe_error_message(response: httpx.Response) -> str:
    """Short, PII-free error summary from a Flutterwave 4xx response for server logs."""
    try:
        payload = response.json()
    except ValueError:
        return f"HTTP {response.status_code}"
    if isinstance(payload, dict):
        message = payload.get("message")
        if isinstance(message, str) and message.strip():
            cleaned = re.sub(r"\+?256\d{9}", "[phone]", message.strip())
            return cleaned[:200]
    return f"HTTP {response.status_code}"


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
            logger.warning(
                "Flutterwave POST %s refused reference=%s with HTTP %s: %s",
                "/transfers",
                reference,
                response.status_code,
                _safe_error_message(response),
            )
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
                "network": network.value,
                "email": self._settings.customer_email,
            },
        )
        if 400 <= response.status_code < 500:
            logger.warning(
                "Flutterwave POST %s refused reference=%s with HTTP %s: %s",
                "/charges",
                reference,
                response.status_code,
                _safe_error_message(response),
            )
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
        raise_for_unknown(response)

    def _call(self, method: str, path: str, **kwargs: Any) -> httpx.Response:
        return call(self._http, self._settings, method, path, **kwargs)


def raise_for_unknown(response: httpx.Response) -> None:
    if response.status_code >= 300:
        raise FlutterwaveError(f"Flutterwave answered HTTP {response.status_code}")


def call(
    http: httpx.Client, settings: FlutterwaveSettings, method: str, path: str, **kwargs: Any
) -> httpx.Response:
    """One Flutterwave API call. No answer, or a refused key, raises `FlutterwaveError`."""
    headers = {"Authorization": f"Bearer {settings.secret_key}"}
    try:
        response = http.request(method, f"{API_URL}{path}", headers=headers, **kwargs)
    except httpx.HTTPError as error:
        raise FlutterwaveError(f"Flutterwave did not answer: {type(error).__name__}") from error
    if response.status_code == 401:
        raise FlutterwaveError("Flutterwave refused the key (HTTP 401)")
    return response


class FlutterwaveCardCheckout:
    """Card repayments on Flutterwave Standard, the hosted checkout (ADR 0017).

    `start` asks `POST /v3/payments` for a payment link with our attempt id as `tx_ref`; the
    borrower types card details on Flutterwave's page, never ours. `status` verifies with
    `GET /v3/transactions/verify_by_reference` and reports the amount and currency Flutterwave
    says it charged, so the service credits only what it asked for.

    A 4xx answer to `start` raises `CheckoutRefused`; a timeout, 5xx or an answer without a
    link raises `FlutterwaveError` (the outcome is unknown). "Not found" on `status` is
    pending: the borrower has not paid yet.
    """

    def __init__(
        self,
        settings: FlutterwaveSettings,
        redirect_url: str,
        client: httpx.Client | None = None,
    ) -> None:
        self._settings = settings
        self._redirect_url = redirect_url
        self._http = client or httpx.Client(timeout=httpx.Timeout(30.0, connect=10.0))

    def start(self, reference: str, amount: Money, customer: CardCustomer) -> str:
        response = call(
            self._http,
            self._settings,
            "POST",
            "/payments",
            json={
                "tx_ref": reference,
                "amount": whole_amount(amount),
                "currency": amount.currency,
                "redirect_url": self._redirect_url,
                "payment_options": "card",
                "customer": {
                    "email": customer.email or self._settings.customer_email,
                    "phone_number": customer.phone.lstrip("+"),
                    "name": customer.name,
                },
                "customizations": {"title": "LendWise repayment"},
            },
        )
        if 400 <= response.status_code < 500:
            logger.warning(
                "Flutterwave POST %s refused reference=%s with HTTP %s: %s",
                "/payments",
                reference,
                response.status_code,
                _safe_error_message(response),
            )
            raise CheckoutRefused(f"Flutterwave refused the checkout (HTTP {response.status_code})")
        raise_for_unknown(response)
        link = (response.json().get("data") or {}).get("link")
        if not isinstance(link, str) or not link.startswith("https://"):
            raise FlutterwaveError("Flutterwave answered without a checkout link")
        return link

    def status(self, reference: str) -> tuple[AttemptStatus, Money | None]:
        response = call(
            self._http,
            self._settings,
            "GET",
            "/transactions/verify_by_reference",
            params={"tx_ref": reference},
        )
        if response.status_code in (400, 404):
            return AttemptStatus.PENDING, None  # not paid yet, so no transaction exists
        raise_for_unknown(response)
        data = response.json(parse_float=Decimal).get("data") or {}
        if data.get("tx_ref") not in (None, reference):
            raise FlutterwaveError("Flutterwave answered about another transaction")
        return charge_status(data.get("status")), reported_amount(data)


def reported_amount(data: dict[str, Any]) -> Money | None:
    """The amount and currency Flutterwave says it charged; None if it did not say clearly."""
    try:
        return Money.of(str(data["amount"]), str(data["currency"]))
    except (KeyError, InvalidMoney, InvalidOperation, ValueError, TypeError):
        return None
