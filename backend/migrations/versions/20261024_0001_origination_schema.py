"""origination schema: loan applications, outbox and idempotency keys

Revision ID: 0001
Revises:
Create Date: 2026-10-24

This revision is a frozen snapshot: it does not import the application's table definitions,
so later code changes cannot silently alter what it creates.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "origination"


def upgrade() -> None:
    op.execute(sa.schema.CreateSchema(SCHEMA, if_not_exists=True))

    op.create_table(
        "loan_applications",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("borrower_id", sa.Text(), nullable=False),
        sa.Column("product_id", sa.Text(), nullable=False),
        sa.Column("product_version", sa.Integer(), nullable=False),
        sa.Column("amount", sa.Numeric(20, 2), nullable=False),
        sa.Column("currency", postgresql.CHAR(3), nullable=False),
        sa.Column("term_months", sa.Integer(), nullable=False),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("decision_outcome", sa.String(16), nullable=True),
        sa.Column("decision_actor_id", sa.Text(), nullable=True),
        sa.Column("decision_reason", sa.Text(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.CheckConstraint("amount > 0", name="ck_loan_applications_amount_positive"),
        sa.CheckConstraint("term_months > 0", name="ck_loan_applications_term_positive"),
        sa.CheckConstraint(
            "product_version > 0", name="ck_loan_applications_product_version_positive"
        ),
        sa.CheckConstraint("version > 0", name="ck_loan_applications_version_positive"),
        sa.CheckConstraint(
            "status IN ('submitted', 'approved', 'rejected')", name="ck_loan_applications_status"
        ),
        sa.CheckConstraint(
            "decision_outcome IS NULL OR decision_outcome IN ('approve', 'reject')",
            name="ck_loan_applications_decision_outcome",
        ),
        sa.CheckConstraint(
            "(status = 'submitted' AND decision_outcome IS NULL AND decision_actor_id IS NULL"
            " AND decision_reason IS NULL AND decided_at IS NULL)"
            " OR (status <> 'submitted' AND decision_outcome IS NOT NULL"
            " AND decision_actor_id IS NOT NULL AND decision_reason IS NOT NULL"
            " AND decided_at IS NOT NULL)",
            name="ck_loan_applications_decision_iff_decided",
        ),
        sa.CheckConstraint(
            "status = 'submitted'"
            " OR (status = 'approved' AND decision_outcome = 'approve')"
            " OR (status = 'rejected' AND decision_outcome = 'reject')",
            name="ck_loan_applications_status_matches_outcome",
        ),
        schema=SCHEMA,
    )

    op.create_table(
        "outbox",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column("event_id", postgresql.UUID(as_uuid=True), nullable=False, unique=True),
        sa.Column("event_type", sa.Text(), nullable=False),
        sa.Column("aggregate_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("payload", postgresql.JSONB(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "recorded_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        schema=SCHEMA,
    )
    # The relay scans unpublished entries in id order; keep that scan small.
    op.create_index(
        "ix_outbox_unpublished",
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
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.PrimaryKeyConstraint("scope", "key", name="pk_idempotency_keys"),
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_table("idempotency_keys", schema=SCHEMA)
    op.drop_index("ix_outbox_unpublished", table_name="outbox", schema=SCHEMA)
    op.drop_table("outbox", schema=SCHEMA)
    op.drop_table("loan_applications", schema=SCHEMA)
    op.execute(sa.schema.DropSchema(SCHEMA))
