"""phone number sign-in for borrowers

Revision ID: 0014
Revises: 0013
Create Date: 2026-11-08

Frozen snapshot: does not import the application's table definitions.
A borrower can sign up with an SMS-proven number alone, so `email` becomes optional.
`login_phone` is separate from `phone_verified_number`, which tracks the mobile money number.
"""

import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("accounts", "email", nullable=True, schema="identity")
    op.add_column("accounts", sa.Column("login_phone", sa.Text()), schema="identity")
    op.add_column("accounts", sa.Column("referral_code", sa.Text()), schema="identity")
    op.create_unique_constraint(
        "accounts_login_phone_key", "accounts", ["login_phone"], schema="identity"
    )
    op.create_check_constraint(
        "ck_accounts_sign_in",
        "accounts",
        "email IS NOT NULL OR login_phone IS NOT NULL",
        schema="identity",
    )


def downgrade() -> None:
    # Fails while phone-only accounts exist: they have no email to satisfy NOT NULL.
    op.drop_constraint("ck_accounts_sign_in", "accounts", schema="identity")
    op.drop_constraint("accounts_login_phone_key", "accounts", schema="identity")
    op.drop_column("accounts", "referral_code", schema="identity")
    op.drop_column("accounts", "login_phone", schema="identity")
    op.alter_column("accounts", "email", nullable=False, schema="identity")
