"""identity schema: borrower accounts, email verification tokens, sessions, email log

Revision ID: 0003
Revises: 0002
Create Date: 2026-10-26

Frozen snapshot: does not import the application's table definitions.
Tokens are stored only as SHA-256 hex digests; passwords only as Argon2id hashes.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003"
down_revision: str | Sequence[str] | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "identity"


def upgrade() -> None:
    op.execute(sa.schema.CreateSchema(SCHEMA, if_not_exists=True))
    op.create_table(
        "accounts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("email", sa.Text(), nullable=False, unique=True),
        sa.Column("email_verified", sa.Boolean(), nullable=False),
        sa.Column("roles", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=True),
        sa.Column("google_subject", sa.Text(), nullable=True, unique=True),
        sa.Column("display_name", sa.Text(), nullable=True),
        sa.Column("onboarding", postgresql.JSONB(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.CheckConstraint("email = lower(btrim(email))", name="ck_accounts_email_normalised"),
        sa.CheckConstraint("version > 0", name="ck_accounts_version_positive"),
        schema=SCHEMA,
    )
    op.create_table(
        "email_verification_tokens",
        sa.Column("token_hash", postgresql.CHAR(64), primary_key=True),
        sa.Column(
            "account_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey(f"{SCHEMA}.accounts.id"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        schema=SCHEMA,
    )
    op.create_index(
        "ix_email_verification_tokens_account",
        "email_verification_tokens",
        ["account_id"],
        schema=SCHEMA,
    )
    op.create_table(
        "sessions",
        sa.Column("token_hash", postgresql.CHAR(64), primary_key=True),
        sa.Column(
            "account_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey(f"{SCHEMA}.accounts.id"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        schema=SCHEMA,
    )
    op.create_index("ix_sessions_account", "sessions", ["account_id"], schema=SCHEMA)
    op.create_table(
        "email_log",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=False),
        schema=SCHEMA,
    )
    op.create_index("ix_email_log_email_sent", "email_log", ["email", "sent_at"], schema=SCHEMA)


def downgrade() -> None:
    op.drop_table("email_log", schema=SCHEMA)
    op.drop_table("sessions", schema=SCHEMA)
    op.drop_table("email_verification_tokens", schema=SCHEMA)
    op.drop_table("accounts", schema=SCHEMA)
    op.execute(sa.schema.DropSchema(SCHEMA))
