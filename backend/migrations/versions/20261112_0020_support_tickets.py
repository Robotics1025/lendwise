"""support: borrower help tickets, their messages, outbox, audit log and idempotency keys

Revision ID: 0020
Revises: 0019
Create Date: 2026-11-12

Frozen snapshot: does not import the application's table definitions (ADR 0016).
MERGE NOTE: if another branch also adds a 0020, renumber this one and re-parent it so the
history stays linear.
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None

S = "support"


def upgrade() -> None:
    op.execute(f"CREATE SCHEMA IF NOT EXISTS {S}")
    op.create_table(
        "tickets",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("reference", sa.Text(), nullable=False),
        sa.Column("borrower_id", sa.Text(), nullable=False),
        sa.Column("category", sa.Text(), nullable=False),
        sa.Column("subject", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("borrower_read_seq", sa.Integer(), nullable=False),
        sa.Column("staff_read_seq", sa.Integer(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.UniqueConstraint("reference", name="uq_tickets_reference"),
        sa.CheckConstraint("reference ~ '^LW-[A-Z0-9]{6}$'", name="ck_tickets_reference"),
        sa.CheckConstraint(
            "category IN ('loan', 'repayment', 'payout', 'account', 'id_check', 'other')",
            name="ck_tickets_category",
        ),
        sa.CheckConstraint("status IN ('open', 'answered', 'closed')", name="ck_tickets_status"),
        sa.CheckConstraint("char_length(subject) BETWEEN 3 AND 80", name="ck_tickets_subject"),
        schema=S,
    )
    op.create_index("ix_tickets_borrower", "tickets", ["borrower_id", "updated_at"], schema=S)
    op.create_index("ix_tickets_activity", "tickets", ["updated_at", "id"], schema=S)
    op.create_index(
        "ix_tickets_status_activity", "tickets", ["status", "updated_at", "id"], schema=S
    )
    op.create_table(
        "messages",
        sa.Column(
            "ticket_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey(f"{S}.tickets.id"),
            nullable=False,
        ),
        sa.Column("seq", sa.Integer(), nullable=False),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("author", sa.Text(), nullable=False),
        sa.Column("author_id", sa.Text(), nullable=True),
        sa.Column("author_name", sa.Text(), nullable=True),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("ticket_id", "seq", name="pk_support_messages"),
        sa.UniqueConstraint("id", name="uq_support_messages_id"),
        sa.CheckConstraint("author IN ('borrower', 'staff', 'system')", name="ck_messages_author"),
        sa.CheckConstraint("char_length(body) BETWEEN 1 AND 2000", name="ck_messages_body"),
        schema=S,
    )
    op.create_table(
        "outbox",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column("event_id", postgresql.UUID(as_uuid=True), nullable=False, unique=True),
        sa.Column("event_type", sa.Text(), nullable=False),
        sa.Column("aggregate_id", sa.Text(), nullable=False),
        sa.Column("payload", postgresql.JSONB(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "recorded_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        schema=S,
    )
    op.create_table(
        "audit_log",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("actor_id", sa.Text(), nullable=False),
        sa.Column("action", sa.Text(), nullable=False),
        sa.Column("ticket_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("borrower_id", sa.Text(), nullable=False),
        sa.Column("detail", postgresql.JSONB(), nullable=False),
        schema=S,
    )
    op.create_index("ix_support_audit_log_ticket", "audit_log", ["ticket_id", "id"], schema=S)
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
    op.drop_index("ix_support_audit_log_ticket", table_name="audit_log", schema=S)
    op.drop_table("audit_log", schema=S)
    op.drop_table("outbox", schema=S)
    op.drop_table("messages", schema=S)
    op.drop_index("ix_tickets_status_activity", table_name="tickets", schema=S)
    op.drop_index("ix_tickets_activity", table_name="tickets", schema=S)
    op.drop_index("ix_tickets_borrower", table_name="tickets", schema=S)
    op.drop_table("tickets", schema=S)
    op.execute(f"DROP SCHEMA IF EXISTS {S}")
