"""Fill a LOCAL development server with realistic test data, through the real HTTP API.

Run from backend/ while the test server runs:
    env -u PYTHONPATH uv run python scripts/seed_local_data.py [http://127.0.0.1:8019]

Every person, phone number and NIN here is fake. Borrowers sign in the way the app does with
fake SMS (`dev-sms:` tokens), staff act with development headers, and money moves through the
fake mobile money provider, so the server must be the development app (create_dev_app) with
LENDING_FAKE_SMS=1, LENDING_MOBILE_MONEY=fake and KYC_AUTO_REVIEW=fake. It refuses any address
that is not this machine. Running it again finds the same people and adds nothing twice.
"""

from __future__ import annotations

import io
import sys
import uuid
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

import httpx
from PIL import Image

from lending.loan_products.domain.terms import TERM_BOUNDS

PIN = "2580"
STAFF_REPLY = "Thanks for telling us. We are checking this now and will update you here."
OFFICER = {"X-Dev-Actor-Id": "seed-officer", "X-Dev-Actor-Roles": "loan_officer"}
MANAGER = {"X-Dev-Actor-Id": "seed-manager", "X-Dev-Actor-Roles": "credit_manager"}
SUPPORT = {"X-Dev-Actor-Id": "seed-support", "X-Dev-Actor-Roles": "operations"}
CONSENTS = {
    "privacy_notice": True,
    "credit_reference_check": True,
    "accurate_information": True,
    "identity_verification": True,
    "marketing": False,
}


@dataclass(frozen=True)
class Person:
    """One fake borrower and where the seeder takes them."""

    name: str
    phone: str  # +2567...; ending 991 makes the fake payout fail
    district: str
    occupation: str
    stage: str
    nin_tail: str = "57"  # the last digits of the NIN; "444" leaves the ID for staff
    amount: str = "80000"
    purpose: str = "Business"
    ticket: tuple[str, str, str] | None = None  # category, subject, message


PEOPLE = [
    Person(
        "Sarah Namutebi",
        "+256700000101",
        "Kampala",
        "Market vendor",
        "repaid",
        purpose="Business",
        ticket=(
            "repayment",
            "Receipt for my last payment",
            "Please send me the receipt for the loan I finished paying.",
        ),
    ),
    Person(
        "John Okello", "+256700000102", "Gulu", "Boda boda rider", "repaying", purpose="Emergency"
    ),
    Person(
        "Grace Atim",
        "+256700000103",
        "Lira",
        "Tailor",
        "repaying",
        amount="100000",
        purpose="Business",
        ticket=(
            "repayment",
            "Paid but the app still shows I owe",
            "I paid UGX 40,000 this morning from my Airtel line but the balance has not changed.",
        ),
    ),
    Person(
        "Moses Waiswa",
        "+256700000104",
        "Jinja",
        "Teacher",
        "active",
        amount="60000",
        purpose="School fees",
    ),
    Person(
        "Ruth Akello",
        "+256700000991",
        "Soroti",
        "Shop attendant",
        "payout_failed",
        purpose="Medical",
        ticket=(
            "payout",
            "My money has not arrived",
            "My loan was approved two hours ago but nothing has reached my phone.",
        ),
    ),
    Person(
        "David Ssali", "+256700000106", "Masaka", "Carpenter", "offer_ready", purpose="Buy goods"
    ),
    Person(
        "Esther Nansubuga",
        "+256700000107",
        "Mukono",
        "Hairdresser",
        "in_review",
        purpose="Business",
    ),
    Person(
        "Peter Mugisha",
        "+256700000108",
        "Mbarara",
        "Farmer",
        "submitted",
        amount="90000",
        purpose="Personal",
    ),
    Person(
        "Joan Nakato",
        "+256700000109",
        "Wakiso",
        "Nurse",
        "submitted",
        amount="50000",
        purpose="Medical",
    ),
    Person("Isaac Opio", "+256700000110", "Arua", "Mechanic", "rejected", purpose="Personal"),
    Person(
        "Agnes Kyomuhendo",
        "+256700000111",
        "Kabarole",
        "Cook",
        "id_pending",
        nin_tail="444",
        ticket=(
            "id_check",
            "How long does the ID check take?",
            "I sent my ID yesterday. When can I borrow?",
        ),
    ),
    Person("Brian Tumusiime", "+256700000112", "Kabale", "Driver", "id_pending", nin_tail="444"),
    Person("Patience Achieng", "+256700000113", "Tororo", "Student", "signed_up"),
]


def check_target(base_url: str) -> None:
    """Refuse anything but this machine: the seeder must never touch a shared or live server."""
    host = urlparse(base_url).hostname
    if host not in {"127.0.0.1", "localhost", "::1"}:
        raise SystemExit(f"refusing to seed {base_url}: only a local development server is allowed")


def _key() -> dict[str, str]:
    return {"Idempotency-Key": f"seed-{uuid.uuid4()}"}


def _ok(response: httpx.Response, what: str) -> Any:
    if response.status_code >= 300:
        raise RuntimeError(f"{what}: HTTP {response.status_code} {response.text[:300]}")
    return response.json() if response.content else None


def _photo(shade: int) -> bytes:
    """A plain image; each kind gets its own shade (one identity never holds an image twice)."""
    out = io.BytesIO()
    Image.new("RGB", (900, 600), (shade, 214, 222)).save(out, format="JPEG")
    return out.getvalue()


def _nin(person: Person, index: int) -> str:
    """CM + 11 digits + a letter; the fake registry reads the last digits."""
    digits = f"{90000000000 + index * 1000:011d}"
    digits = digits[: 11 - len(person.nin_tail)] + person.nin_tail
    return f"CM{digits}A"


def _sign_in(client: httpx.Client, person: Person) -> dict[str, str]:
    session = _ok(
        client.post("/v1/auth/phone", json={"id_token": f"dev-sms:{person.phone}", "pin": PIN}),
        f"sign in {person.name}",
    )
    return {"Authorization": f"Bearer {session['token']}"}


def _onboard_and_verify(
    client: httpx.Client, me: dict[str, str], person: Person, index: int
) -> None:
    account = _ok(client.get("/v1/me", headers=me), "me")
    if account.get("identity_status") not in (None, "not_started"):
        return  # already done on an earlier run
    if not account.get("onboarding_completed"):
        _ok(
            client.post(
                "/v1/me/onboarding",
                headers=me,
                json={
                    "full_name": person.name,
                    "mobile_money_number": person.phone.lstrip("+"),
                    "consents": CONSENTS,
                    "profile": {
                        "nationality": "Ugandan",
                        "district": person.district,
                        "address": f"{person.district} town",
                        "employment_status": "employed",
                        "occupation": person.occupation,
                        "employer": None,
                        "income_source": "salary",
                        "monthly_income": "900000",
                    },
                },
            ),
            f"onboard {person.name}",
        )
    _ok(
        client.put(
            "/v1/me/identity",
            headers=me,
            json={
                "nin": _nin(person, index),
                "card_number": f"{index:09d}",
                "date_of_birth": "1992-03-14",
            },
        ),
        f"identity details {person.name}",
    )
    for shade, kind in ((205, "id_front"), (150, "id_back"), (100, "selfie")):
        photo = _photo(shade)
        _ok(
            client.post(
                "/v1/me/identity/documents",
                headers=me,
                data={"kind": kind},
                files={"file": (f"{kind}.jpg", photo, "image/jpeg")},
            ),
            f"upload {kind} {person.name}",
        )
    _ok(client.post("/v1/me/identity/submission", headers=me), f"submit identity {person.name}")


def _product(client: httpx.Client) -> dict[str, Any]:
    return pick_product(_ok(client.get("/v1/loan-products/published"), "products"))


def pick_product(products: list[dict[str, Any]]) -> dict[str, Any]:
    """A published product whose terms are all 7 to 30 days or one month (ADR 0027), day first.

    An older database may still hold longer PLACEHOLDER versions; those are skipped.
    """

    def within(p: dict[str, Any]) -> bool:
        low, high = TERM_BOUNDS[p["term_unit"]]
        return low <= p["allowed_terms"][0] and p["allowed_terms"][-1] <= high

    usable = [p for p in products if within(p)]
    if not usable:
        raise SystemExit(
            "no published product keeps every term within a month (ADR 0027); publish compliant "
            "PLACEHOLDER terms first, e.g. with a fresh database"
        )
    return next((p for p in usable if p["term_unit"] == "day"), usable[0])


def _apply(
    client: httpx.Client, me: dict[str, str], person: Person, product: dict[str, Any]
) -> dict[str, Any]:
    return _ok(
        client.post(
            "/v1/loan-applications",
            headers={**me, **_key()},
            json={
                "product_id": product["product_id"],
                "product_version": product["version"],
                "amount": person.amount,
                "currency": product["currency"],
                "term": product["allowed_terms"][-1],
                "term_unit": product["term_unit"],
                "applicant": {"purpose": person.purpose},
            },
        ),
        f"apply {person.name}",
    )


def _assign(client: httpx.Client, application_id: str) -> None:
    _ok(
        client.post(
            f"/v1/loan-applications/{application_id}/assignment",
            headers={**OFFICER, **_key()},
            json={"assignee_id": OFFICER["X-Dev-Actor-Id"]},
        ),
        "assign",
    )


def _decide(client: httpx.Client, application_id: str, outcome: str) -> dict[str, Any]:
    return _ok(
        client.post(
            f"/v1/loan-applications/{application_id}/decision",
            headers={**OFFICER, **_key()},
            json={
                "outcome": outcome,
                "reason_codes": ["A01"] if outcome == "approve" else ["R01"],
                "note": "Seeded test decision",
            },
        ),
        f"decide {outcome}",
    )


def _accept(client: httpx.Client, me: dict[str, str], decided: dict[str, Any]) -> None:
    offer = decided["offer"]
    _ok(
        client.post(
            f"/v1/loan-applications/{decided['id']}/offer/acceptance",
            headers={**me, **_key()},
            json={
                "quote_total_repayable": offer["quote"]["total_repayable"],
                "confirmation_text": offer["confirmation_text_required"],
            },
        ),
        "accept offer",
    )


def _my_loan(client: httpx.Client, me: dict[str, str]) -> dict[str, Any]:
    loans = _ok(client.get("/v1/me/loans", headers=me), "my loans")
    return loans[0]


def _repay(client: httpx.Client, me: dict[str, str], loan: dict[str, Any], amount: str) -> None:
    _ok(
        client.post(
            f"/v1/me/loans/{loan['id']}/repayments",
            headers={**me, **_key()},
            json={"amount": amount},
        ),
        "repay",
    )
    _my_loan(client, me)  # lets the fake provider settle the collection


def _take_to_stage(
    client: httpx.Client, me: dict[str, str], person: Person, product: dict[str, Any]
) -> None:
    if _ok(client.get("/v1/me/loan-applications", headers=me), "my applications")["items"]:
        return  # already seeded on an earlier run
    application = _apply(client, me, person, product)
    if person.stage == "submitted":
        return
    _assign(client, application["id"])
    if person.stage == "in_review":
        return
    if person.stage == "rejected":
        _decide(client, application["id"], "reject")
        return
    decided = _decide(client, application["id"], "approve")
    if person.stage == "offer_ready":
        return
    _accept(client, me, decided)
    loan = _my_loan(client, me)
    if person.stage == "repaid":
        _repay(client, me, loan, str(int(float(loan["balance"]))))
    elif person.stage == "repaying":
        _repay(client, me, loan, str(int(float(loan["balance"]) // 2)))


def _ticket(client: httpx.Client, me: dict[str, str], person: Person, answer: bool) -> None:
    if person.ticket is None:
        return
    if _ok(client.get("/v1/me/support/tickets", headers=me), "my tickets")["items"]:
        return
    category, subject, message = person.ticket
    ticket = _ok(
        client.post(
            "/v1/me/support/tickets",
            headers={**me, **_key()},
            json={"category": category, "subject": subject, "message": message},
        ),
        f"ticket {person.name}",
    )
    if answer:
        _ok(
            client.post(
                f"/v1/support/tickets/{ticket['id']}/messages",
                headers={**SUPPORT, **_key()},
                json={"body": STAFF_REPLY},
            ),
            "staff reply",
        )


def seed(client: httpx.Client) -> dict[str, int]:
    """Create (or find) every fake borrower and take each to their stage."""
    product = _product(client)
    for index, person in enumerate(PEOPLE, start=1):
        me = _sign_in(client, person)
        if person.stage != "signed_up":
            _onboard_and_verify(client, me, person, index)
        if person.stage not in ("signed_up", "id_pending"):
            _take_to_stage(client, me, person, product)
        # Staff have answered two chats; the others wait for a reply.
        _ticket(client, me, person, answer=person.stage in ("repaid", "payout_failed"))
    return {"borrowers": len(PEOPLE)}


def main() -> int:
    base_url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8019"
    check_target(base_url)
    with httpx.Client(base_url=base_url, timeout=30) as client:
        summary = seed(client)
    print(f"Seeded {summary['borrowers']} fake borrowers on {base_url}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
