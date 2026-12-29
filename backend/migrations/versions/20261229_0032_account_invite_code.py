"""Add unique server-generated invite_code to identity.accounts.

Revision ID: 0032
Revises: 0031
Create Date: 2026-12-29

Frozen snapshot: does not import the application's table definitions.
"""

import secrets
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0032"
down_revision: str | Sequence[str] | None = "0031"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "identity"
TABLE = "accounts"
CONSTRAINT = "uq_accounts_invite_code"
ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789"
PREFIX = "LW-"
LENGTH = 6


def _new_code(seen: set[str]) -> str:
    for _ in range(20):
        code = f"{PREFIX}{''.join(secrets.choice(ALPHABET) for _ in range(LENGTH))}"
        if code not in seen:
            seen.add(code)
            return code
    raise RuntimeError("could not allocate unique invite_code during migration 0032")


def upgrade() -> None:
    op.add_column(TABLE, sa.Column("invite_code", sa.Text(), nullable=True), schema=SCHEMA)
    bind = op.get_bind()
    existing = bind.execute(
        sa.text("SELECT invite_code FROM identity.accounts WHERE invite_code IS NOT NULL")
    ).scalars()
    seen: set[str] = set(existing)
    borrowers = bind.execute(
        sa.text(
            "SELECT id FROM identity.accounts WHERE 'borrower' = ANY(roles) AND invite_code IS NULL"
        )
    ).scalars()
    for account_id in borrowers:
        bind.execute(
            sa.text("UPDATE identity.accounts SET invite_code = :code WHERE id = :id"),
            {"code": _new_code(seen), "id": account_id},
        )
    op.create_unique_constraint(CONSTRAINT, TABLE, ["invite_code"], schema=SCHEMA)


def downgrade() -> None:
    op.drop_constraint(CONSTRAINT, TABLE, schema=SCHEMA, type_="unique")
    op.drop_column(TABLE, "invite_code", schema=SCHEMA)
