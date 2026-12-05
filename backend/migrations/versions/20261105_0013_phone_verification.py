"""Record phone ownership independently of identity approval and lending eligibility."""

import sqlalchemy as sa
from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("accounts", sa.Column("phone_verified_number", sa.Text()), schema="identity")
    op.add_column(
        "accounts", sa.Column("phone_verified_at", sa.DateTime(timezone=True)), schema="identity"
    )


def downgrade() -> None:
    op.drop_column("accounts", "phone_verified_at", schema="identity")
    op.drop_column("accounts", "phone_verified_number", schema="identity")
