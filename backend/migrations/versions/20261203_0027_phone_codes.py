"""identity: texted sign-in codes (ADR 0034)

Revision ID: 0027
Revises: 0026
Create Date: 2026-12-03

Frozen snapshot: does not import the application's table definitions. Only an HMAC of each
code is stored.
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0027"
down_revision = "0026"
branch_labels = None
depends_on = None

S = "identity"


def upgrade() -> None:
    op.create_table(
        "phone_codes",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("phone", sa.Text(), nullable=False),
        sa.Column("digest", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("used", sa.Boolean(), nullable=False),
        schema=S,
    )
    op.create_index(
        "ix_phone_codes_phone_created", "phone_codes", ["phone", "created_at"], schema=S
    )
    op.create_index("ix_phone_codes_created", "phone_codes", ["created_at"], schema=S)


def downgrade() -> None:
    op.drop_index("ix_phone_codes_created", table_name="phone_codes", schema=S)
    op.drop_index("ix_phone_codes_phone_created", table_name="phone_codes", schema=S)
    op.drop_table("phone_codes", schema=S)
