"""identity verification: ID details and review, ID document metadata, audit log, idempotency

Revision ID: 0004
Revises: 0003
Create Date: 2026-10-27

Frozen snapshot: does not import the application's table definitions.
ID images are NOT stored here: only metadata and the key of the encrypted blob (ADR 0006).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004"
down_revision: str | Sequence[str] | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "identity"
STATUSES = "'not_started', 'in_progress', 'pending', 'verified', 'rejected'"
KINDS = "'id_front', 'id_back', 'selfie'"
# A decided identity has a full review record; a pending one has a submission and no review.
REVIEW_CONSISTENT = (
    "(review_outcome IS NULL) = (reviewed_at IS NULL)"
    " AND (review_outcome IS NULL) = (reviewed_by IS NULL)"
    " AND (review_outcome IS NULL) = (review_reason_code IS NULL)"
    " AND (review_outcome IS NULL) = (review_note IS NULL)"
    " AND (review_outcome IS NULL OR review_outcome IN ('verify', 'reject'))"
    " AND (status <> 'verified' OR review_outcome IS NOT DISTINCT FROM 'verify')"
    " AND (status <> 'rejected' OR review_outcome IS NOT DISTINCT FROM 'reject')"
    " AND (status <> 'pending' OR (submitted_at IS NOT NULL AND review_outcome IS NULL))"
)
DETAILS_TOGETHER = (
    "(nin IS NULL) = (card_number IS NULL) AND (nin IS NULL) = (date_of_birth IS NULL)"
)


def upgrade() -> None:
    op.create_table(
        "identity_verifications",
        sa.Column(
            "account_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey(f"{SCHEMA}.accounts.id"),
            primary_key=True,
        ),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("nin", sa.Text(), nullable=True),
        sa.Column("card_number", sa.Text(), nullable=True),
        sa.Column("date_of_birth", sa.Date(), nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_outcome", sa.String(8), nullable=True),
        sa.Column("review_reason_code", sa.Text(), nullable=True),
        sa.Column("review_note", sa.Text(), nullable=True),
        sa.Column("reviewed_by", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.CheckConstraint(f"status IN ({STATUSES})", name="ck_identity_verifications_status"),
        sa.CheckConstraint("version > 0", name="ck_identity_verifications_version_positive"),
        sa.CheckConstraint(REVIEW_CONSISTENT, name="ck_identity_verifications_review"),
        sa.CheckConstraint(DETAILS_TOGETHER, name="ck_identity_verifications_details"),
        sa.CheckConstraint(
            "nin IS NULL OR nin ~ '^C[MF][A-Z0-9]{12}$'", name="ck_identity_verifications_nin"
        ),
        sa.CheckConstraint(
            "card_number IS NULL OR card_number ~ '^[0-9]{9}$'",
            name="ck_identity_verifications_card_number",
        ),
        schema=SCHEMA,
    )
    op.create_index(
        "ix_identity_verifications_queue",
        "identity_verifications",
        ["status", "submitted_at", "account_id"],
        schema=SCHEMA,
    )
    op.create_table(
        "identity_documents",
        sa.Column(
            "account_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey(f"{SCHEMA}.accounts.id"),
            nullable=False,
        ),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("storage_key", sa.Text(), nullable=False, unique=True),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("sha256", postgresql.CHAR(64), nullable=False),
        sa.PrimaryKeyConstraint("account_id", "kind", name="pk_identity_documents"),
        sa.CheckConstraint(f"kind IN ({KINDS})", name="ck_identity_documents_kind"),
        sa.CheckConstraint(
            "size_bytes > 0 AND width > 0 AND height > 0", name="ck_identity_documents_positive"
        ),
        schema=SCHEMA,
    )
    op.create_table(
        "audit_log",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("actor_id", sa.Text(), nullable=False),
        sa.Column("action", sa.Text(), nullable=False),
        sa.Column("account_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("detail", postgresql.JSONB(), nullable=False),
        schema=SCHEMA,
    )
    op.create_index("ix_audit_log_account", "audit_log", ["account_id", "id"], schema=SCHEMA)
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
        sa.PrimaryKeyConstraint("scope", "key", name="pk_identity_idempotency_keys"),
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_table("idempotency_keys", schema=SCHEMA)
    op.drop_table("audit_log", schema=SCHEMA)
    op.drop_table("identity_documents", schema=SCHEMA)
    op.drop_table("identity_verifications", schema=SCHEMA)
