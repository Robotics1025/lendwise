"""loan terms in days or months: term_months becomes term + term_unit (ADR 0007)

Revision ID: 0006
Revises: 0005
Create Date: 2026-10-28

Frozen snapshot: does not import the application's table definitions.

Existing rows are kept: every stored application was for a month product, so `term_unit` is
backfilled with 'month' and `term` keeps the old `term_months` value. Stored binding offers gain
the same two fields inside their quote, so an offer still renders exactly as issued.
Downgrade refuses while any day-term application exists, because `term_months` cannot hold it.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: str | Sequence[str] | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "origination"
TABLE = "loan_applications"


def upgrade() -> None:
    op.drop_constraint("ck_loan_applications_term_positive", TABLE, schema=SCHEMA)
    op.alter_column(TABLE, "term_months", new_column_name="term", schema=SCHEMA)
    op.add_column(
        TABLE,
        sa.Column("term_unit", sa.String(8), nullable=False, server_default=sa.text("'month'")),
        schema=SCHEMA,
    )
    op.alter_column(TABLE, "term_unit", server_default=None, schema=SCHEMA)
    op.create_check_constraint(
        "ck_loan_applications_term_positive", TABLE, "term > 0", schema=SCHEMA
    )
    op.create_check_constraint(
        "ck_loan_applications_term_unit", TABLE, "term_unit IN ('day', 'month')", schema=SCHEMA
    )
    op.execute(
        f"UPDATE {SCHEMA}.{TABLE} SET offer = jsonb_set("
        "jsonb_set(offer, '{quote,term}', to_jsonb(term)), '{quote,term_unit}', '\"month\"')"
        " WHERE offer IS NOT NULL"
    )


def downgrade() -> None:
    bind = op.get_bind()
    days = bind.execute(
        sa.text(f"SELECT count(*) FROM {SCHEMA}.{TABLE} WHERE term_unit <> 'month'")
    ).scalar_one()
    if days:
        raise RuntimeError(f"{days} applications have day terms; term_months cannot hold them")
    op.execute(
        f"UPDATE {SCHEMA}.{TABLE} SET offer = jsonb_set(offer, '{{quote}}',"
        " (offer -> 'quote') - 'term' - 'term_unit') WHERE offer IS NOT NULL"
    )
    op.drop_constraint("ck_loan_applications_term_unit", TABLE, schema=SCHEMA)
    op.drop_constraint("ck_loan_applications_term_positive", TABLE, schema=SCHEMA)
    op.drop_column(TABLE, "term_unit", schema=SCHEMA)
    op.alter_column(TABLE, "term", new_column_name="term_months", schema=SCHEMA)
    op.create_check_constraint(
        "ck_loan_applications_term_positive", TABLE, "term_months > 0", schema=SCHEMA
    )
