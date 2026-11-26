"""origination: credit bureau checks for loan applications (ADR 0030)

Revision ID: 0024
Revises: 0023
Create Date: 2026-11-26

Frozen snapshot: does not import the application's table definitions. One row per check; the
newest per application is shown to staff. Scores are kept as JSON with decimals as strings.
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None

S = "origination"


def upgrade() -> None:
    op.create_table(
        "credit_checks",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "application_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey(f"{S}.loan_applications.id"),
            nullable=False,
        ),
        sa.Column("checked_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("reference", sa.Text()),
        sa.Column("scores", postgresql.JSONB(), nullable=False),
        sa.Column("open_loans", sa.Integer()),
        sa.Column("worst_days_in_arrears", sa.Integer()),
        sa.Column("note", sa.Text()),
        sa.CheckConstraint(
            "status IN ('scored', 'no_file', 'unavailable')", name="ck_credit_checks_status"
        ),
        schema=S,
    )
    op.create_index(
        "ix_credit_checks_application_checked",
        "credit_checks",
        ["application_id", sa.text("checked_at DESC")],
        schema=S,
    )


def downgrade() -> None:
    op.drop_index("ix_credit_checks_application_checked", table_name="credit_checks", schema=S)
    op.drop_table("credit_checks", schema=S)
