"""password login lockout on identity.accounts

Revision ID: 0029
Revises: 0028
Create Date: 2026-12-29

Frozen snapshot: does not import the application's table definitions.
Mirrors PIN lockout: 5 failed password sign-in attempts lock the account for 15 minutes.
"""

import sqlalchemy as sa
from alembic import op

revision = "0029"
down_revision = "0028"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "accounts",
        sa.Column("password_failures", sa.Integer(), nullable=False, server_default="0"),
        schema="identity",
    )
    op.add_column(
        "accounts",
        sa.Column("password_locked_until", sa.DateTime(timezone=True), nullable=True),
        schema="identity",
    )


def downgrade() -> None:
    op.drop_column("accounts", "password_locked_until", schema="identity")
    op.drop_column("accounts", "password_failures", schema="identity")
