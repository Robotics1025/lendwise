"""identity: mobile money numbers borrowers add to repay from

Revision ID: 0019
Revises: 0018
Create Date: 2026-11-12

Frozen snapshot: does not import the application's table definitions (ADR 0015).
The SMS-proven sign-in number is not stored here: it stays on the account and is always the
primary method. The number a repayment was collected from needs no column: it is already part
of each payment attempt in `servicing.loans.document`.
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None

S = "identity"


def upgrade() -> None:
    op.create_table(
        "payment_methods",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "account_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey(f"{S}.accounts.id"),
            nullable=False,
        ),
        sa.Column("msisdn", sa.Text(), nullable=False),
        sa.Column("network", sa.Text(), nullable=False),
        sa.Column("label", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(r"msisdn ~ '^\+256[0-9]{9}$'", name="ck_payment_methods_msisdn"),
        sa.CheckConstraint("network IN ('MTN', 'AIRTEL')", name="ck_payment_methods_network"),
        sa.CheckConstraint(
            "label IS NULL OR char_length(label) BETWEEN 1 AND 40",
            name="ck_payment_methods_label",
        ),
        sa.UniqueConstraint("account_id", "msisdn", name="uq_payment_methods_account_msisdn"),
        schema=S,
    )
    op.create_index(
        "ix_payment_methods_account", "payment_methods", ["account_id", "created_at"], schema=S
    )


def downgrade() -> None:
    op.drop_index("ix_payment_methods_account", table_name="payment_methods", schema=S)
    op.drop_table("payment_methods", schema=S)
