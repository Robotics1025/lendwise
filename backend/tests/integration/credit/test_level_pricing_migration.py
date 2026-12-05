"""Migration 0026 copies the live product price onto the levels (ADR 0032). TEST FIXTURES."""

from __future__ import annotations

import json
from datetime import UTC, datetime

import pytest
from sqlalchemy import Engine, text

from lending.credit.infrastructure.postgres import POLICY_ID, PostgresCreditStore
from tests.integration.conftest import alembic_config, truncate_all

AT = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)
PRODUCT_TERMS = {
    "currency": "UGX",
    # Stored the way the retired loan_products adapter wrote it.
    "min_amount": {"amount": "50000", "currency": "UGX"},
    "max_amount": {"amount": "2000000", "currency": "UGX"},
    "term_unit": "day",
    "allowed_terms": [7, 14, 21, 30],
    "repayment_style": "weekly_instalments",
    "monthly_interest_rate": "2.5000",
    "interest_basis": "flat",
    "fees": [{"name": "Processing", "kind": "percentage", "value": "1.5"}],
}


@pytest.mark.postgres
def test_0026_prices_every_level_from_the_published_product(engine: Engine) -> None:
    from alembic import command

    config = alembic_config(engine.url.render_as_string(hide_password=False))
    truncate_all(engine)
    command.downgrade(config, "0025")  # type: ignore[arg-type]
    try:
        with engine.begin() as conn:
            conn.execute(
                text("INSERT INTO loan_products.products (id, version) VALUES ('quick', 1)")
            )
            conn.execute(
                text(
                    "INSERT INTO loan_products.product_versions (product_id, number, terms,"
                    " status, drafted_by, drafted_at, authors, last_edited_at, approver_id,"
                    " approval_reference, approved_at, open_for_applications)"
                    " VALUES ('quick', 1, CAST(:terms AS jsonb), 'published', 'pm', :at,"
                    " ARRAY['pm'], :at, 'ap', 'REF-1', :at, true)"
                ),
                {"terms": json.dumps(PRODUCT_TERMS), "at": AT},
            )
            conn.execute(
                text("INSERT INTO credit.limit_policies (id, version) VALUES (:id, 1)"),
                {"id": POLICY_ID},
            )
            conn.execute(
                text(
                    "INSERT INTO credit.limit_policy_versions (number, levels, start_level,"
                    " default_after_days, status, author_id, approver_id, created_at,"
                    " last_edited_at, published_at)"
                    " VALUES (1, CAST(:levels AS jsonb), 1, 30, 'published', 'pm', 'ap', :at,"
                    " :at, :at)"
                ),
                {
                    "levels": json.dumps(
                        [{"level": 1, "limit": "100000"}, {"level": 2, "limit": "200000"}]
                    ),
                    "at": AT,
                },
            )
    finally:
        command.upgrade(config, "head")  # type: ignore[arg-type]

    try:
        with PostgresCreditStore(engine).unit_of_work() as uow:
            policy = uow.policies.get()
        assert policy is not None and policy.in_force is not None
        terms = policy.in_force.terms
        assert terms.priced
        assert [(str(lv.monthly_interest_rate), str(lv.fee_percent)) for lv in terms.levels] == [
            ("2.5000", "1.5"),
            ("2.5000", "1.5"),
        ]
        assert terms.min_amount is not None and terms.min_amount.amount == 50000
    finally:
        truncate_all(engine)
