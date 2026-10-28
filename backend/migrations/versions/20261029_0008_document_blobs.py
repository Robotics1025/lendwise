"""identity document blobs: encrypted ID images stored in PostgreSQL (ADR 0006)

Revision ID: 0008
Revises: 0007
Create Date: 2026-10-29

Frozen snapshot: does not import the application's table definitions.
`KYC_STORAGE=postgres` keeps the Fernet ciphertext of each ID image here, so images survive
container restarts without a persistent disk. The application encrypts before writing: this
table never holds a plaintext image. `storage_key` matches `identity_documents.storage_key`; there
is no foreign key because the blob is written before its metadata row is committed.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008"
down_revision: str | Sequence[str] | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "identity"
_UUID = "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"
KEY_PATTERN = f"^{_UUID}/{_UUID}$"


def upgrade() -> None:
    op.create_table(
        "document_blobs",
        sa.Column("storage_key", sa.Text(), primary_key=True),
        sa.Column("ciphertext", sa.LargeBinary(), nullable=False),
        sa.Column(
            "stored_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint(f"storage_key ~ '{KEY_PATTERN}'", name="ck_document_blobs_storage_key"),
        sa.CheckConstraint("octet_length(ciphertext) > 0", name="ck_document_blobs_not_empty"),
        schema=SCHEMA,
    )


def downgrade() -> None:
    # Dropping the table would destroy ID images; move them to another store first.
    stored = op.get_bind().execute(sa.text(f"SELECT count(*) FROM {SCHEMA}.document_blobs"))
    if stored.scalar_one():
        raise RuntimeError(
            "identity.document_blobs still holds ID images; move them to another document "
            "store before downgrading below 0008"
        )
    op.drop_table("document_blobs", schema=SCHEMA)
