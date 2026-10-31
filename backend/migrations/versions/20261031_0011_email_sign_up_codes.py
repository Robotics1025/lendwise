"""email sign-up codes: the latest 6-digit code emailed to an account (digest only)

Revision ID: 0011
Revises: 0010
Create Date: 2026-10-31

Frozen snapshot: does not import the application's table definitions.
Sign-up is now email -> 6-digit code -> password. Each account keeps at most one live code: its
SHA-256 digest (bound to the account id), when it was issued, when it expires (15 minutes) and
how many wrong guesses it has taken (dead at 5). All four columns are set together or not at all.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0011"
down_revision: str | Sequence[str] | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "identity"
TABLE = "accounts"
TOGETHER = (
    "(email_code_digest IS NULL AND email_code_issued_at IS NULL"
    " AND email_code_expires_at IS NULL AND email_code_attempts IS NULL)"
    " OR (email_code_digest IS NOT NULL AND email_code_issued_at IS NOT NULL"
    " AND email_code_expires_at > email_code_issued_at"
    " AND email_code_attempts BETWEEN 0 AND 5)"
)


def upgrade() -> None:
    op.add_column(
        TABLE, sa.Column("email_code_digest", postgresql.CHAR(64), nullable=True), schema=SCHEMA
    )
    op.add_column(
        TABLE,
        sa.Column("email_code_issued_at", sa.DateTime(timezone=True), nullable=True),
        schema=SCHEMA,
    )
    op.add_column(
        TABLE,
        sa.Column("email_code_expires_at", sa.DateTime(timezone=True), nullable=True),
        schema=SCHEMA,
    )
    op.add_column(
        TABLE, sa.Column("email_code_attempts", sa.Integer(), nullable=True), schema=SCHEMA
    )
    op.create_check_constraint("ck_accounts_email_code", TABLE, TOGETHER, schema=SCHEMA)


def downgrade() -> None:
    # Outstanding codes are short-lived; the emailed link still verifies after a downgrade.
    op.drop_constraint("ck_accounts_email_code", TABLE, type_="check", schema=SCHEMA)
    for column in (
        "email_code_attempts",
        "email_code_expires_at",
        "email_code_issued_at",
        "email_code_digest",
    ):
        op.drop_column(TABLE, column, schema=SCHEMA)
