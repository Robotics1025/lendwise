"""privacy: borrowers' data-rights requests, their audit log and idempotency keys

Revision ID: 0018
Revises: 0016
Create Date: 2026-11-11

MERGE NOTE: numbered 0018 because another branch adds 0017 in parallel. When both land,
re-parent this file onto 0017 (`down_revision = "0017"`) so the history stays linear.

Frozen snapshot: does not import the application's table definitions (ADR 0010).
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0018"
down_revision = "0016"
branch_labels = None
depends_on = None

S = "privacy"


def upgrade() -> None:
    op.execute(f"CREATE SCHEMA IF NOT EXISTS {S}")
    op.create_table(
        "data_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("borrower_id", sa.Text(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("details", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_by", sa.Text(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "kind IN ('access', 'deletion', 'correction', 'withdraw_consent')",
            name="ck_data_requests_kind",
        ),
        sa.CheckConstraint(
            "(status = 'received' AND decided_at IS NULL AND decided_by IS NULL"
            " AND note IS NULL)"
            " OR (status IN ('completed', 'refused') AND decided_at IS NOT NULL"
            " AND decided_by IS NOT NULL AND note IS NOT NULL)",
            name="ck_data_requests_decision",
        ),
        sa.CheckConstraint("char_length(details) <= 1000", name="ck_data_requests_details"),
        sa.CheckConstraint("char_length(note) <= 1000", name="ck_data_requests_note"),
        schema=S,
    )
    op.create_index(
        "ix_data_requests_borrower", "data_requests", ["borrower_id", "created_at"], schema=S
    )
    op.create_index("ix_data_requests_status_due", "data_requests", ["status", "due_at"], schema=S)
    op.create_index(
        "ux_data_requests_open",
        "data_requests",
        ["borrower_id", "kind"],
        unique=True,
        schema=S,
        postgresql_where=sa.text("status = 'received'"),
    )
    op.create_table(
        "audit_log",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("actor_id", sa.Text(), nullable=False),
        sa.Column("action", sa.Text(), nullable=False),
        sa.Column("request_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("borrower_id", sa.Text(), nullable=False),
        sa.Column("detail", postgresql.JSONB(), nullable=False),
        schema=S,
    )
    op.create_index("ix_privacy_audit_log_request", "audit_log", ["request_id", "id"], schema=S)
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


def downgrade() -> None:
    op.drop_table("idempotency_keys", schema=S)
    op.drop_index("ix_privacy_audit_log_request", table_name="audit_log", schema=S)
    op.drop_table("audit_log", schema=S)
    op.drop_index("ux_data_requests_open", table_name="data_requests", schema=S)
    op.drop_index("ix_data_requests_status_due", table_name="data_requests", schema=S)
    op.drop_index("ix_data_requests_borrower", table_name="data_requests", schema=S)
    op.drop_table("data_requests", schema=S)
    op.execute(f"DROP SCHEMA IF EXISTS {S}")
