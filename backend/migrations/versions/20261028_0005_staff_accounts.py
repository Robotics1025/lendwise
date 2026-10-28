"""staff accounts: active flag, invite and sign-in timestamps, token purpose

Revision ID: 0005
Revises: 0004
Create Date: 2026-10-28

Frozen snapshot: does not import the application's table definitions.
Staff share `identity.accounts` with borrowers; an account holds the `borrower` role alone or staff
roles only. Invite (set-password) tokens share the email token table, told apart by `purpose`.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: str | Sequence[str] | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "identity"


def upgrade() -> None:
    op.add_column(
        "accounts",
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
        schema=SCHEMA,
    )
    for name in ("invited_at", "activated_at", "last_sign_in_at"):
        op.add_column(
            "accounts", sa.Column(name, sa.DateTime(timezone=True), nullable=True), schema=SCHEMA
        )
    op.create_check_constraint(
        "ck_accounts_roles_exclusive",
        "accounts",
        "NOT ('borrower' = ANY(roles) AND cardinality(roles) > 1)",
        schema=SCHEMA,
    )
    op.add_column(
        "email_verification_tokens",
        sa.Column(
            "purpose", sa.String(16), nullable=False, server_default=sa.text("'verify_email'")
        ),
        schema=SCHEMA,
    )
    op.create_check_constraint(
        "ck_email_verification_tokens_purpose",
        "email_verification_tokens",
        "purpose IN ('verify_email', 'set_password')",
        schema=SCHEMA,
    )


def downgrade() -> None:
    # Without `purpose`, an invite token would read as an email verification token.
    op.execute(f"DELETE FROM {SCHEMA}.email_verification_tokens WHERE purpose <> 'verify_email'")
    op.drop_constraint(
        "ck_email_verification_tokens_purpose", "email_verification_tokens", schema=SCHEMA
    )
    op.drop_column("email_verification_tokens", "purpose", schema=SCHEMA)
    op.drop_constraint("ck_accounts_roles_exclusive", "accounts", schema=SCHEMA)
    for name in ("last_sign_in_at", "activated_at", "invited_at", "active"):
        op.drop_column("accounts", name, schema=SCHEMA)
