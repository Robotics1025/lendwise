"""support: AI assistant conversations

Revision ID: 0030
Revises: 0029
Create Date: 2026-12-29

Frozen snapshot: does not import the application's table definitions (ADR 0016).
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0030"
down_revision = "0029"
branch_labels = None
depends_on = None

S = "support"


def upgrade() -> None:
    op.create_table(
        "assistant_conversations",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("borrower_id", sa.Text(), nullable=False),
        sa.Column("topic", sa.Text(), nullable=True),
        sa.Column("messages", postgresql.JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        schema=S,
    )
    op.create_index(
        "ix_assistant_conversations_borrower",
        "assistant_conversations",
        ["borrower_id", "updated_at"],
        schema=S,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_assistant_conversations_borrower",
        table_name="assistant_conversations",
        schema=S,
    )
    op.drop_table("assistant_conversations", schema=S)
