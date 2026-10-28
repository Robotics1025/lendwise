"""loan_products schema: versioned products with maker-checker state, outbox, idempotency

Revision ID: 0009
Revises: 0008
Create Date: 2026-10-29

Frozen snapshot: does not import the application's table definitions.
Until now products lived in memory and were lost on restart. One row per product carries the
optimistic concurrency token; one row per version carries its terms (JSON with decimal strings),
lifecycle, authors, approval and retirement. The database re-checks the lifecycle, one draft
and one open version per product, and that no author approves their own version.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0009"
down_revision: str | Sequence[str] | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "loan_products"


def upgrade() -> None:
    op.execute(f"CREATE SCHEMA IF NOT EXISTS {SCHEMA}")
    op.create_table(
        "products",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.CheckConstraint("id ~ '^[a-z0-9][a-z0-9-]{0,63}$'", name="ck_products_id_format"),
        sa.CheckConstraint("version > 0", name="ck_products_version_positive"),
        schema=SCHEMA,
    )
    op.create_table(
        "product_versions",
        sa.Column("product_id", sa.Text(), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("terms", postgresql.JSONB(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("drafted_by", sa.Text(), nullable=False),
        sa.Column("drafted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("authors", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("last_edited_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("approver_id", sa.Text(), nullable=True),
        sa.Column("approval_reference", sa.Text(), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("retired_by", sa.Text(), nullable=True),
        sa.Column("retirement_reason", sa.Text(), nullable=True),
        sa.Column("retired_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("open_for_applications", sa.Boolean(), nullable=False),
        sa.PrimaryKeyConstraint("product_id", "number", name="pk_product_versions"),
        sa.ForeignKeyConstraint(
            ["product_id"], [f"{SCHEMA}.products.id"], name="fk_product_versions_product"
        ),
        sa.CheckConstraint("number > 0", name="ck_product_versions_number_positive"),
        sa.CheckConstraint(
            "status IN ('draft', 'published', 'retired')", name="ck_product_versions_status"
        ),
        sa.CheckConstraint(
            "(status = 'draft') = (approver_id IS NULL)"
            " AND (approver_id IS NULL) = (approval_reference IS NULL)"
            " AND (approver_id IS NULL) = (approved_at IS NULL)"
            " AND (status = 'retired') = (retired_at IS NOT NULL)"
            " AND (retired_at IS NULL) = (retired_by IS NULL)"
            " AND (retired_at IS NULL) = (retirement_reason IS NULL)"
            " AND (NOT open_for_applications OR status = 'published')",
            name="ck_product_versions_lifecycle",
        ),
        sa.CheckConstraint(
            "drafted_by = ANY(authors)"
            " AND (approver_id IS NULL OR NOT (approver_id = ANY(authors)))",
            name="ck_product_versions_maker_checker",
        ),
        schema=SCHEMA,
    )
    op.create_index(
        "ux_product_versions_one_draft",
        "product_versions",
        ["product_id"],
        unique=True,
        schema=SCHEMA,
        postgresql_where=sa.text("status = 'draft'"),
    )
    op.create_index(
        "ux_product_versions_one_open",
        "product_versions",
        ["product_id"],
        unique=True,
        schema=SCHEMA,
        postgresql_where=sa.text("open_for_applications"),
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
        "ix_loan_products_outbox_unpublished",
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
        sa.PrimaryKeyConstraint("scope", "key", name="pk_loan_products_idempotency_keys"),
        schema=SCHEMA,
    )


def downgrade() -> None:
    # Dropping the schema would destroy published products that loans pin; refuse while any exist.
    stored = op.get_bind().execute(sa.text(f"SELECT count(*) FROM {SCHEMA}.products"))
    if stored.scalar_one():
        raise RuntimeError(
            "loan_products.products still holds products; export them before downgrading below 0009"
        )
    op.drop_table("idempotency_keys", schema=SCHEMA)
    op.drop_index("ix_loan_products_outbox_unpublished", table_name="outbox", schema=SCHEMA)
    op.drop_table("outbox", schema=SCHEMA)
    op.drop_index("ux_product_versions_one_open", table_name="product_versions", schema=SCHEMA)
    op.drop_index("ux_product_versions_one_draft", table_name="product_versions", schema=SCHEMA)
    op.drop_table("product_versions", schema=SCHEMA)
    op.drop_table("products", schema=SCHEMA)
    op.execute(f"DROP SCHEMA IF EXISTS {SCHEMA}")
