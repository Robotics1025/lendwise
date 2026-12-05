"""Two staff roles and no assignment (ADR 0035)

Revision ID: 0028
Revises: 0027
Create Date: 2026-12-05

Frozen snapshot: does not import the application's table definitions.

- Staff accounts keep only `admin` or `auditor`. Anyone who could act (loan officer, credit
  manager, product manager, product approver, operations, admin) becomes `admin`; an account
  that was only an auditor stays `auditor`.
- Applications are no longer assigned: `assignee_id` and its check are dropped. Applications
  still `in_review` stay so; staff decide them as before.
- Late loans are no longer assigned: `servicing.loan_assignments` is dropped.

The downgrade restores the column, check and table empty; the old roles cannot be recovered.
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0028"
down_revision = "0027"
branch_labels = None
depends_on = None

ACTING = (
    "ARRAY['loan_officer','credit_manager','product_manager','product_approver',"
    "'operations','admin']::text[]"
)


def upgrade() -> None:
    op.execute(
        f"""
        UPDATE identity.accounts
        SET roles = CASE
            WHEN roles && {ACTING} THEN ARRAY['admin']::text[]
            ELSE ARRAY['auditor']::text[]
        END
        WHERE NOT ('borrower' = ANY(roles))
        """
    )
    # Postgres drops the in-review-needs-an-assignee check together with the column.
    op.drop_column("loan_applications", "assignee_id", schema="origination")
    op.drop_table("loan_assignments", schema="servicing")


def downgrade() -> None:
    op.create_table(
        "loan_assignments",
        sa.Column("loan_id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("staff_id", sa.Text(), nullable=False),
        sa.Column("staff_name", sa.Text()),
        sa.Column("assigned_by", sa.Text(), nullable=False),
        sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=False),
        schema="servicing",
    )
    op.add_column(
        "loan_applications",
        sa.Column("assignee_id", sa.Text(), nullable=True),
        schema="origination",
    )
    # NOT VALID: applications left in review after the upgrade have no assignee to restore.
    op.execute(
        "ALTER TABLE origination.loan_applications"
        " ADD CONSTRAINT ck_loan_applications_in_review_assigned"
        " CHECK (status <> 'in_review' OR assignee_id IS NOT NULL) NOT VALID"
    )
