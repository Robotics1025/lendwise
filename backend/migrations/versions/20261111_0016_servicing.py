"""servicing: loans after acceptance, their journal, idempotency keys and outbox

Revision ID: 0016
Revises: 0015
Create Date: 2026-11-11

Frozen snapshot: does not import the application's table definitions (ADR 0010).
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None

S = "servicing"


def upgrade() -> None:
    op.execute(f"CREATE SCHEMA IF NOT EXISTS {S}")
    op.create_table(
        "loans",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("borrower_id", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("opened_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("has_open_payments", sa.Boolean(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("document", postgresql.JSONB(), nullable=False),
        schema=S,
    )
    op.create_index("ix_loans_borrower", "loans", ["borrower_id", "opened_at"], schema=S)
    op.create_index("ix_loans_status", "loans", ["status", "opened_at"], schema=S)
    op.create_index("ix_loans_open_payments", "loans", ["has_open_payments"], schema=S)
    op.create_table(
        "journal_entries",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("loan_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("posted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("memo", sa.Text(), nullable=False),
        sa.Column("lines", postgresql.JSONB(), nullable=False),
        schema=S,
    )
    op.create_index(
        "ix_journal_entries_loan", "journal_entries", ["loan_id", "posted_at"], schema=S
    )
    op.create_table(
        "idempotency_keys",
        sa.Column("scope", sa.Text(), nullable=False),
        sa.Column("key", sa.Text(), nullable=False),
        sa.Column("fingerprint", sa.Text(), nullable=False),
        sa.Column("resource_id", sa.Text(), nullable=False),
        sa.Column("response", sa.Text(), nullable=False),
        sa.PrimaryKeyConstraint("scope", "key"),
        schema=S,
    )
    op.create_table(
        "outbox",
        sa.Column("position", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("event_id", postgresql.UUID(as_uuid=True), nullable=False, unique=True),
        sa.Column("event_type", sa.Text(), nullable=False),
        sa.Column("aggregate_id", sa.Text(), nullable=False),
        sa.Column("payload", postgresql.JSONB(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        schema=S,
    )


def downgrade() -> None:
    op.drop_table("outbox", schema=S)
    op.drop_table("idempotency_keys", schema=S)
    op.drop_table("journal_entries", schema=S)
    op.drop_index("ix_loans_open_payments", table_name="loans", schema=S)
    op.drop_index("ix_loans_status", table_name="loans", schema=S)
    op.drop_index("ix_loans_borrower", table_name="loans", schema=S)
    op.drop_table("loans", schema=S)
    op.execute(f"DROP SCHEMA IF EXISTS {S}")
