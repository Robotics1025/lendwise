"""application lifecycle: applicant profile, SLA, assignment, reason codes, binding offers

Revision ID: 0002
Revises: 0001
Create Date: 2026-10-25

Frozen snapshot: does not import the application's table definitions.

Existing rows are kept:
- `decision_reason` becomes `decision_note` (the free-text reason was an internal note).
- decided rows get an empty `reason_codes` array (they predate the catalogue).
- `sla_due_at` is backfilled with `submitted_at`, so open legacy applications show as due now
  rather than silently getting a fresh deadline.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002"
down_revision: str | Sequence[str] | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "origination"
TABLE = "loan_applications"
OPEN = "status IN ('submitted', 'in_review')"

OLD_CONSTRAINTS = {
    "ck_loan_applications_status": "status IN ('submitted', 'approved', 'rejected')",
    "ck_loan_applications_decision_iff_decided": (
        "(status = 'submitted' AND decision_outcome IS NULL AND decision_actor_id IS NULL"
        " AND decision_reason IS NULL AND decided_at IS NULL)"
        " OR (status <> 'submitted' AND decision_outcome IS NOT NULL"
        " AND decision_actor_id IS NOT NULL AND decision_reason IS NOT NULL"
        " AND decided_at IS NOT NULL)"
    ),
    "ck_loan_applications_status_matches_outcome": (
        "status = 'submitted'"
        " OR (status = 'approved' AND decision_outcome = 'approve')"
        " OR (status = 'rejected' AND decision_outcome = 'reject')"
    ),
}

NEW_CONSTRAINTS = {
    "ck_loan_applications_status": (
        "status IN ('submitted', 'in_review', 'approved', 'offer_accepted', 'rejected',"
        " 'offer_expired')"
    ),
    "ck_loan_applications_decision_iff_decided": (
        f"({OPEN} AND decision_outcome IS NULL AND decision_actor_id IS NULL"
        " AND decision_note IS NULL AND reason_codes IS NULL AND decided_at IS NULL)"
        f" OR (NOT {OPEN} AND decision_outcome IS NOT NULL AND decision_actor_id IS NOT NULL"
        " AND decision_note IS NOT NULL AND reason_codes IS NOT NULL AND decided_at IS NOT NULL)"
    ),
    "ck_loan_applications_status_matches_outcome": (
        f"{OPEN}"
        " OR (status IN ('approved', 'offer_accepted', 'offer_expired')"
        " AND decision_outcome = 'approve')"
        " OR (status = 'rejected' AND decision_outcome = 'reject')"
    ),
    "ck_loan_applications_in_review_assigned": "status <> 'in_review' OR assignee_id IS NOT NULL",
    "ck_loan_applications_offer_consistent": (
        "(offer IS NULL) = (offer_expires_at IS NULL)"
        " AND (offer IS NULL OR decision_outcome = 'approve')"
        " AND (status NOT IN ('offer_accepted', 'offer_expired') OR offer IS NOT NULL)"
    ),
    "ck_loan_applications_acceptance_iff_accepted": (
        "(status = 'offer_accepted') = (acceptance IS NOT NULL)"
        " AND (acceptance IS NULL) = (offer_accepted_at IS NULL)"
    ),
}


def new_columns() -> list[sa.Column[object]]:
    return [
        sa.Column("applicant", postgresql.JSONB(), nullable=True),
        sa.Column("sla_due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("assignee_id", sa.Text(), nullable=True),
        sa.Column("reason_codes", postgresql.ARRAY(sa.Text()), nullable=True),
        sa.Column("offer", postgresql.JSONB(), nullable=True),
        sa.Column("offer_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("offer_accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("acceptance", postgresql.JSONB(), nullable=True),
    ]


def upgrade() -> None:
    for name in OLD_CONSTRAINTS:
        op.drop_constraint(name, TABLE, schema=SCHEMA, type_="check")
    op.alter_column(TABLE, "decision_reason", new_column_name="decision_note", schema=SCHEMA)
    for column in new_columns():
        op.add_column(TABLE, column, schema=SCHEMA)

    op.execute(f"UPDATE {SCHEMA}.{TABLE} SET sla_due_at = submitted_at")
    op.execute(
        f"UPDATE {SCHEMA}.{TABLE} SET reason_codes = '{{}}' WHERE decision_outcome IS NOT NULL"
    )
    op.alter_column(TABLE, "sla_due_at", nullable=False, schema=SCHEMA)

    for name, condition in NEW_CONSTRAINTS.items():
        op.create_check_constraint(name, TABLE, condition, schema=SCHEMA)

    op.create_index("ix_loan_applications_submitted", TABLE, ["submitted_at", "id"], schema=SCHEMA)
    op.create_index(
        "ix_loan_applications_borrower_submitted",
        TABLE,
        ["borrower_id", "submitted_at", "id"],
        schema=SCHEMA,
    )
    op.create_index(
        "ix_loan_applications_offer_due",
        TABLE,
        ["offer_expires_at"],
        schema=SCHEMA,
        postgresql_where=sa.text("status = 'approved'"),
    )


def downgrade() -> None:
    """Only possible while every row still fits the 0001 lifecycle."""
    for name in ("offer_due", "borrower_submitted", "submitted"):
        op.drop_index(f"ix_loan_applications_{name}", table_name=TABLE, schema=SCHEMA)
    for name in NEW_CONSTRAINTS:
        op.drop_constraint(name, TABLE, schema=SCHEMA, type_="check")
    for column in reversed(new_columns()):
        op.drop_column(TABLE, column.name, schema=SCHEMA)
    op.alter_column(TABLE, "decision_note", new_column_name="decision_reason", schema=SCHEMA)
    for name, condition in OLD_CONSTRAINTS.items():
        op.create_check_constraint(name, TABLE, condition, schema=SCHEMA)
