"""credit: loan pricing moves onto the levels; products are retired (ADR 0032)

Revision ID: 0026
Revises: 0025
Create Date: 2026-11-27

Adds `credit.limit_policy_versions.min_amount` and copies the price of the published day
product (monthly rate, percentage fees and smallest amount) onto every level of every level
policy version that has no price yet, so loans keep being priced exactly as before until staff
publish new level prices. Fixed-amount product fees cannot be expressed per level and are
dropped (none are in use). The loan_products tables are left in place, unused, for the record.

Frozen snapshot: plain SQL, no application imports.
"""

import json
from decimal import Decimal

import sqlalchemy as sa
from alembic import op

revision = "0026"
down_revision = "0025"
branch_labels = None
depends_on = None


def _amount(value: object) -> Decimal:
    """Product terms store money as {"amount": "…", "currency": "…"}; plain strings also work."""
    if isinstance(value, dict):
        value = value["amount"]
    return Decimal(str(value))


def _product_price(conn: sa.engine.Connection) -> tuple[str, str, Decimal] | None:
    rows = conn.execute(
        sa.text(
            "SELECT terms FROM loan_products.product_versions"
            " WHERE status = 'published' AND open_for_applications"
            " ORDER BY (terms->>'term_unit' = 'day') DESC, approved_at DESC NULLS LAST LIMIT 1"
        )
    ).fetchall()
    if not rows:
        return None
    terms = rows[0][0]
    if isinstance(terms, str):
        terms = json.loads(terms)
    fee = sum(
        (_amount(f["value"]) for f in terms.get("fees", []) if f.get("kind") == "percentage"),
        Decimal(0),
    )
    return str(terms["monthly_interest_rate"]), f"{fee:f}", _amount(terms["min_amount"])


def upgrade() -> None:
    op.add_column(
        "limit_policy_versions",
        sa.Column("min_amount", sa.Numeric(18, 4), nullable=True),
        schema="credit",
    )
    conn = op.get_bind()
    price = _product_price(conn)
    if price is None:
        return
    rate, fee, minimum = price
    versions = conn.execute(
        sa.text("SELECT number, levels FROM credit.limit_policy_versions")
    ).fetchall()
    for number, levels in versions:
        if isinstance(levels, str):
            levels = json.loads(levels)
        if all("monthly_interest_rate" in lv for lv in levels):
            continue
        for lv in levels:
            lv.setdefault("monthly_interest_rate", rate)
            lv.setdefault("fee_percent", fee)
        smallest = min(minimum, Decimal(str(levels[0]["limit"])))
        conn.execute(
            sa.text(
                "UPDATE credit.limit_policy_versions"
                " SET levels = CAST(:levels AS jsonb), min_amount = :minimum WHERE number = :n"
            ),
            {"levels": json.dumps(levels), "minimum": smallest, "n": number},
        )


def downgrade() -> None:
    op.drop_column("limit_policy_versions", "min_amount", schema="credit")
