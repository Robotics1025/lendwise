"""identity: the borrower's chosen profile photo

Revision ID: 0023
Revises: 0022
Create Date: 2026-11-17

Frozen snapshot: does not import the application's table definitions (ADR 0021).
Metadata only; the image is a Fernet-encrypted blob in the document store (`document_blobs`
when `KYC_STORAGE=postgres`) under `storage_key`. Not ID evidence: the identity
`profile_photo` document is a separate thing.
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None

S = "identity"
_UUID = "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"


def upgrade() -> None:
    op.create_table(
        "account_avatars",
        sa.Column(
            "account_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey(f"{S}.accounts.id"),
            primary_key=True,
        ),
        sa.Column("storage_key", sa.Text(), nullable=False),
        sa.Column("sha256", postgresql.CHAR(64), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            f"storage_key ~ '^{_UUID}/{_UUID}$'", name="ck_account_avatars_storage_key"
        ),
        sa.CheckConstraint(
            "width > 0 AND height > 0 AND size_bytes > 0 AND version > 0",
            name="ck_account_avatars_positive",
        ),
        schema=S,
    )


def downgrade() -> None:
    op.drop_table("account_avatars", schema=S)
