"""identity: one pending or verified identity per National ID and per ID card (ADR 0022)

Revision ID: 0022
Revises: 0020
Create Date: 2026-11-14

Frozen snapshot: does not import the application's table definitions.
The NIN and card number pattern CHECKs already exist (migration 0004).
MERGE NOTE: 0021 is reserved for the profile-photo branch (account_avatars). When both land,
re-parent this revision onto 0021 so the history stays linear.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0022"
down_revision: str | Sequence[str] | None = "0020"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "identity"
HOLDS_ID = "status IN ('pending', 'verified')"


def _refuse_duplicates(column: str) -> None:
    """Fail with the clashing accounts named, so staff can resolve them before migrating."""
    rows = (
        op.get_bind()
        .execute(
            sa.text(
                f"SELECT {column}, array_agg(account_id::text) AS accounts"
                f" FROM {SCHEMA}.identity_verifications WHERE {HOLDS_ID}"
                f" GROUP BY {column} HAVING count(*) > 1"
            )
        )
        .all()
    )
    if rows:
        clashes = "; ".join(", ".join(row.accounts) for row in rows)
        raise RuntimeError(
            f"accounts share a pending or verified identity ({column}): {clashes}. "
            "Reject the duplicate identities, then migrate again."
        )


def upgrade() -> None:
    _refuse_duplicates("upper(nin)")
    _refuse_duplicates("card_number")
    op.execute(
        f"CREATE UNIQUE INDEX uq_identity_verifications_nin"
        f" ON {SCHEMA}.identity_verifications (upper(nin)) WHERE {HOLDS_ID}"
    )
    op.execute(
        f"CREATE UNIQUE INDEX uq_identity_verifications_card"
        f" ON {SCHEMA}.identity_verifications (card_number) WHERE {HOLDS_ID}"
    )


def downgrade() -> None:
    op.execute(f"DROP INDEX IF EXISTS {SCHEMA}.uq_identity_verifications_card")
    op.execute(f"DROP INDEX IF EXISTS {SCHEMA}.uq_identity_verifications_nin")
