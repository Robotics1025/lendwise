"""A test card checkout page for the development app only (ADR 0017).

Stands in for the provider's hosted page when the fake card checkout is wired: a tester pays
with a test card or declines, then is sent to the real return route like Flutterwave would
send them. Nothing is charged. `install_dev_card_checkout` refuses to mount it unless
`LENDING_ENV=development`, and only `create_dev_app` calls it.
"""

from __future__ import annotations

import os
from html import escape
from typing import Annotated, Protocol
from urllib.parse import quote

from fastapi import APIRouter, FastAPI, Form
from fastapi.responses import HTMLResponse, RedirectResponse

from lending.servicing.presentation.http import small_page
from lending.shared.domain.money import Money

PREFIX = "/dev/card-checkout"


class DevCardCheckout(Protocol):
    """The fake card provider, as the test page needs it."""

    def amount(self, reference: str) -> Money | None: ...

    def settle(self, reference: str, outcome: str) -> bool: ...


def _not_found() -> HTMLResponse:
    return small_page("Test checkout", "<p>No such test checkout.</p>", status_code=404)


def dev_card_checkout_router(checkout: DevCardCheckout) -> APIRouter:
    router = APIRouter(prefix=PREFIX, tags=["development"], include_in_schema=False)

    @router.get("/{reference}", response_class=HTMLResponse)
    def page(reference: str) -> HTMLResponse:
        amount = checkout.amount(reference)
        if amount is None:
            return _not_found()
        shown = escape(f"{amount.currency} {amount.amount:,f}")
        action = escape(f"{PREFIX}/{quote(reference, safe='')}")
        return small_page(
            "Test checkout",
            "<p><strong>TEST CHECKOUT</strong>: no real card is charged.</p>"
            f"<p>Amount: {shown}</p>"
            f'<form method="post" action="{action}">'
            '<button name="outcome" value="success">Pay with test card</button>'
            '<button name="outcome" value="decline">Decline</button></form>',
        )

    @router.post("/{reference}", response_model=None)
    def settle(
        reference: str, outcome: Annotated[str, Form(max_length=16)]
    ) -> RedirectResponse | HTMLResponse:
        if outcome not in ("success", "decline"):
            return small_page("Test checkout", "<p>Unknown outcome.</p>", status_code=422)
        if checkout.amount(reference) is None:
            return _not_found()
        checkout.settle(reference, outcome)
        status = "successful" if outcome == "success" else "cancelled"
        target = f"/v1/payments/card/return?tx_ref={quote(reference, safe='')}&status={status}"
        return RedirectResponse(target, status_code=303)

    return router


def install_dev_card_checkout(app: FastAPI, checkout: DevCardCheckout) -> None:
    """Mount the test checkout page. Refuses outside `LENDING_ENV=development`."""
    if os.environ.get("LENDING_ENV") != "development":
        raise RuntimeError("the test card checkout is for LENDING_ENV=development only")
    app.include_router(dev_card_checkout_router(checkout))
