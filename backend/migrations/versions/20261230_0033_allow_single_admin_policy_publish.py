"""Allow any admin to publish their own borrowing-limit policy draft.

Revision ID: 0033
Revises: 0032
Create Date: 2026-12-30

Frozen snapshot: does not import the application's table definitions.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0033"
down_revision: str | Sequence[str] | None = "0032"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "credit"
TABLE = "limit_policy_versions"
CONSTRAINT = "ck_limit_policy_versions_maker_checker"


def upgrade() -> None:
    op.drop_constraint(CONSTRAINT, TABLE, schema=SCHEMA, type_="check")


def downgrade() -> None:
    op.create_check_constraint(
        CONSTRAINT,
        TABLE,
        "approver_id IS NULL OR approver_id <> author_id",
        schema=SCHEMA,
    )
