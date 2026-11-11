"""index accounts by the invite code they signed up with

Revision ID: 0015
Revises: 0014
Create Date: 2026-11-11

Frozen snapshot: does not import the application's table definitions.
A borrower's invite page lists the friends who typed their number as the code.
"""

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_accounts_referral_code", "accounts", ["referral_code"], schema="identity")


def downgrade() -> None:
    op.drop_index("ix_accounts_referral_code", table_name="accounts", schema="identity")
