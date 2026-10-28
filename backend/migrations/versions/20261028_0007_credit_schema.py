"""credit schema: versioned limit policies and borrowers' limit ladders (ADR 0007)

Revision ID: 0007
Revises: 0006
Create Date: 2026-10-28

Frozen snapshot: does not import the application's table definitions.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0007"
down_revision: str | Sequence[str] | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "credit"
CAUSES = "'policy_start', 'promotion', 'hold', 'demotion', 'manual', 'policy_change'"


def upgrade() -> None:
    op.execute(f"CREATE SCHEMA IF NOT EXISTS {SCHEMA}")
    op.create_table(
        "limit_policies",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.CheckConstraint("version > 0", name="ck_limit_policies_version_positive"),
        schema=SCHEMA,
    )
    op.create_table(
        "limit_policy_versions",
        sa.Column("number", sa.Integer(), primary_key=True, autoincrement=False),
        sa.Column("levels", postgresql.JSONB(), nullable=False),
        sa.Column("start_level", sa.Integer(), nullable=False),
        sa.Column("default_after_days", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("author_id", sa.Text(), nullable=False),
        sa.Column("approver_id", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_edited_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("retired_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("number > 0", name="ck_limit_policy_versions_number_positive"),
        sa.CheckConstraint(
            "status IN ('draft', 'published', 'retired')", name="ck_limit_policy_versions_status"
        ),
        sa.CheckConstraint(
            "(status = 'draft') = (approver_id IS NULL)"
            " AND (approver_id IS NULL) = (published_at IS NULL)"
            " AND (status = 'retired') = (retired_at IS NOT NULL)",
            name="ck_limit_policy_versions_lifecycle",
        ),
        sa.CheckConstraint(
            "approver_id IS NULL OR approver_id <> author_id",
            name="ck_limit_policy_versions_maker_checker",
        ),
        sa.CheckConstraint(
            "start_level > 0 AND default_after_days > 0",
            name="ck_limit_policy_versions_positive",
        ),
        schema=SCHEMA,
    )
    for status in ("published", "draft"):
        op.create_index(
            f"ux_limit_policy_versions_one_{status}",
            "limit_policy_versions",
            ["status"],
            unique=True,
            schema=SCHEMA,
            postgresql_where=sa.text(f"status = '{status}'"),
        )
    op.create_table(
        "borrower_limits",
        sa.Column("borrower_id", sa.Text(), primary_key=True),
        sa.Column("level", sa.Integer(), nullable=False),
        sa.Column("frozen", sa.Boolean(), nullable=False),
        sa.Column("manual_limit", sa.Numeric(20, 2), nullable=True),
        sa.Column("currency", postgresql.CHAR(3), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.CheckConstraint("level > 0", name="ck_borrower_limits_level_positive"),
        sa.CheckConstraint(
            "manual_limit IS NULL OR manual_limit >= 0",
            name="ck_borrower_limits_manual_non_negative",
        ),
        sa.CheckConstraint("version > 0", name="ck_borrower_limits_version_positive"),
        schema=SCHEMA,
    )
    op.create_table(
        "borrower_limit_changes",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column(
            "borrower_id",
            sa.Text(),
            sa.ForeignKey(
                f"{SCHEMA}.borrower_limits.borrower_id", name="fk_limit_changes_borrower"
            ),
            nullable=False,
        ),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("from_limit", sa.Numeric(20, 2), nullable=False),
        sa.Column("to_limit", sa.Numeric(20, 2), nullable=False),
        sa.Column("currency", postgresql.CHAR(3), nullable=False),
        sa.Column("cause", sa.String(16), nullable=False),
        sa.Column("actor_id", sa.Text(), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.CheckConstraint(f"cause IN ({CAUSES})", name="ck_borrower_limit_changes_cause"),
        sa.CheckConstraint(
            "cause <> 'manual' OR (actor_id IS NOT NULL AND reason IS NOT NULL)",
            name="ck_borrower_limit_changes_manual_audited",
        ),
        sa.CheckConstraint(
            "from_limit >= 0 AND to_limit >= 0", name="ck_borrower_limit_changes_non_negative"
        ),
        schema=SCHEMA,
    )
    op.create_index(
        "ix_borrower_limit_changes_borrower",
        "borrower_limit_changes",
        ["borrower_id", "id"],
        schema=SCHEMA,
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
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        schema=SCHEMA,
    )
    op.create_index(
        "ix_credit_outbox_unpublished",
        "outbox",
        ["id"],
        schema=SCHEMA,
        postgresql_where=sa.text("published_at IS NULL"),
    )
    op.create_table(
        "idempotency_keys",
        sa.Column("scope", sa.Text(), nullable=False),
        sa.Column("key", sa.Text(), nullable=False),
        sa.Column("fingerprint", sa.Text(), nullable=False),
        sa.Column("resource_id", sa.Text(), nullable=False),
        sa.Column("response", sa.Text(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.PrimaryKeyConstraint("scope", "key", name="pk_credit_idempotency_keys"),
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.execute(f"DROP SCHEMA {SCHEMA} CASCADE")
