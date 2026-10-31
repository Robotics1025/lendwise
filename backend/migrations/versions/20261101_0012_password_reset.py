"""password reset: emailed codes carry a purpose, reset tokens join the email token table

Revision ID: 0012
Revises: 0011
Create Date: 2026-11-01

Frozen snapshot: does not import the application's table definitions.
An account's emailed 6-digit code is now either a sign-up code (`verify_email`) or a password
recovery code (`reset_password`), so one can never be redeemed as the other. Existing codes are
sign-up codes. A redeemed recovery code yields a 15-minute, single-use `reset_password` token in
`email_verification_tokens` (digest only).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0012"
down_revision: str | Sequence[str] | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "identity"
TABLE = "accounts"
TOKENS = "email_verification_tokens"
CODE_CHECK = "ck_accounts_email_code"
PURPOSE_CHECK = "ck_email_verification_tokens_purpose"

CODE_0011 = (
    "(email_code_digest IS NULL AND email_code_issued_at IS NULL"
    " AND email_code_expires_at IS NULL AND email_code_attempts IS NULL)"
    " OR (email_code_digest IS NOT NULL AND email_code_issued_at IS NOT NULL"
    " AND email_code_expires_at > email_code_issued_at"
    " AND email_code_attempts BETWEEN 0 AND 5)"
)
CODE_0012 = (
    "(email_code_digest IS NULL AND email_code_issued_at IS NULL"
    " AND email_code_expires_at IS NULL AND email_code_attempts IS NULL"
    " AND email_code_purpose IS NULL)"
    " OR (email_code_digest IS NOT NULL AND email_code_issued_at IS NOT NULL"
    " AND email_code_expires_at > email_code_issued_at"
    " AND email_code_attempts BETWEEN 0 AND 5"
    " AND email_code_purpose IS NOT NULL"
    " AND email_code_purpose IN ('verify_email', 'reset_password'))"
)


def upgrade() -> None:
    op.add_column(
        TABLE, sa.Column("email_code_purpose", sa.String(16), nullable=True), schema=SCHEMA
    )
    op.execute(
        f"UPDATE {SCHEMA}.{TABLE} SET email_code_purpose = 'verify_email'"
        " WHERE email_code_digest IS NOT NULL"
    )
    op.drop_constraint(CODE_CHECK, TABLE, type_="check", schema=SCHEMA)
    op.create_check_constraint(CODE_CHECK, TABLE, CODE_0012, schema=SCHEMA)
    op.drop_constraint(PURPOSE_CHECK, TOKENS, type_="check", schema=SCHEMA)
    op.create_check_constraint(
        PURPOSE_CHECK,
        TOKENS,
        "purpose IN ('verify_email', 'set_password', 'reset_password')",
        schema=SCHEMA,
    )


def downgrade() -> None:
    # Without a purpose, a recovery code would read as a sign-up code (and a reset token is
    # unknown to the old schema): drop the outstanding ones. They live 15 minutes anyway.
    op.execute(f"DELETE FROM {SCHEMA}.{TOKENS} WHERE purpose = 'reset_password'")
    op.drop_constraint(PURPOSE_CHECK, TOKENS, type_="check", schema=SCHEMA)
    op.create_check_constraint(
        PURPOSE_CHECK, TOKENS, "purpose IN ('verify_email', 'set_password')", schema=SCHEMA
    )
    op.execute(
        f"UPDATE {SCHEMA}.{TABLE} SET email_code_digest = NULL, email_code_issued_at = NULL,"
        " email_code_expires_at = NULL, email_code_attempts = NULL, email_code_purpose = NULL"
        " WHERE email_code_purpose = 'reset_password'"
    )
    op.drop_constraint(CODE_CHECK, TABLE, type_="check", schema=SCHEMA)
    op.create_check_constraint(CODE_CHECK, TABLE, CODE_0011, schema=SCHEMA)
    op.drop_column(TABLE, "email_code_purpose", schema=SCHEMA)
