"""servicing: collections follow-ups and who is on each late loan (ADR 0031)

Revision ID: 0025
Revises: 0024
Create Date: 2026-11-27

Frozen snapshot: does not import the application's table definitions. Follow-ups are
append-only; loan_assignments holds at most one row per loan.
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None

S = "servicing"


def upgrade() -> None:
    op.create_table(
        "follow_ups",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("loan_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("author_id", sa.Text(), nullable=False),
        sa.Column("author_name", sa.Text()),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("channel", sa.Text(), nullable=False),
        sa.Column("outcome", sa.Text()),
        sa.Column("reason", sa.Text()),
        sa.Column("note", sa.Text(), nullable=False),
        sa.Column("promise_amount", sa.Numeric(18, 2)),
        sa.Column("promise_currency", sa.Text()),
        sa.Column("promise_by", sa.Date()),
        sa.CheckConstraint(
            "channel IN ('call', 'sms', 'visit', 'note')", name="ck_follow_ups_channel"
        ),
        schema=S,
    )
    op.create_index(
        "ix_follow_ups_loan_at", "follow_ups", ["loan_id", sa.text("at DESC")], schema=S
    )
    op.create_table(
        "loan_assignments",
        sa.Column("loan_id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("staff_id", sa.Text(), nullable=False),
        sa.Column("staff_name", sa.Text()),
        sa.Column("assigned_by", sa.Text(), nullable=False),
        sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=False),
        schema=S,
    )


def downgrade() -> None:
    op.drop_table("loan_assignments", schema=S)
    op.drop_index("ix_follow_ups_loan_at", table_name="follow_ups", schema=S)
    op.drop_table("follow_ups", schema=S)
