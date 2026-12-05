"""notifications: inbox, devices, preferences, delivery log, relay cursors; identity outbox

Revision ID: 0017
Revises: 0016
Create Date: 2026-11-11

Frozen snapshot: does not import the application's table definitions (ADR 0012).
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None

S = "notifications"


def upgrade() -> None:
    op.execute(f"CREATE SCHEMA IF NOT EXISTS {S}")
    op.create_table(
        "notifications",
        sa.Column("seq", sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False, unique=True),
        sa.Column("source_key", sa.Text(), nullable=False, unique=True),
        sa.Column("borrower_id", sa.Text(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("data", postgresql.JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        schema=S,
    )
    op.create_index("ix_notifications_borrower", "notifications", ["borrower_id", "seq"], schema=S)
    op.create_table(
        "device_tokens",
        sa.Column("token", sa.Text(), primary_key=True),
        sa.Column("borrower_id", sa.Text(), nullable=False),
        sa.Column("platform", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "platform IN ('android', 'ios', 'web')", name="ck_device_tokens_platform"
        ),
        schema=S,
    )
    op.create_index("ix_device_tokens_borrower", "device_tokens", ["borrower_id"], schema=S)
    op.create_table(
        "preferences",
        sa.Column("borrower_id", sa.Text(), primary_key=True),
        sa.Column("push", sa.Boolean(), nullable=False),
        sa.Column("sms", sa.Boolean(), nullable=False),
        sa.Column("email", sa.Boolean(), nullable=False),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        schema=S,
    )
    op.create_table(
        "deliveries",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column("source_key", sa.Text(), nullable=False),
        sa.Column("channel", sa.Text(), nullable=False),
        sa.Column("borrower_id", sa.Text(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("detail", sa.Text(), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("source_key", "channel", name="uq_deliveries_source_channel"),
        sa.CheckConstraint(
            "status IN ('sending', 'sent', 'failed', 'skipped')", name="ck_deliveries_status"
        ),
        schema=S,
    )
    op.create_index("ix_deliveries_borrower", "deliveries", ["borrower_id", "id"], schema=S)
    op.create_table(
        "relay_cursors",
        sa.Column("source", sa.Text(), primary_key=True),
        sa.Column("position", sa.BigInteger(), nullable=False),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        schema=S,
    )
    # Identity decisions and referrals are published through an outbox, like other contexts.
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
        schema="identity",
    )


def downgrade() -> None:
    op.drop_table("outbox", schema="identity")
    op.drop_table("relay_cursors", schema=S)
    op.drop_index("ix_deliveries_borrower", table_name="deliveries", schema=S)
    op.drop_table("deliveries", schema=S)
    op.drop_table("preferences", schema=S)
    op.drop_index("ix_device_tokens_borrower", table_name="device_tokens", schema=S)
    op.drop_table("device_tokens", schema=S)
    op.drop_index("ix_notifications_borrower", table_name="notifications", schema=S)
    op.drop_table("notifications", schema=S)
    op.execute(f"DROP SCHEMA IF EXISTS {S}")
