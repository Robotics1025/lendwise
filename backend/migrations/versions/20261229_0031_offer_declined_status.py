"""Allow borrowers to decline an open offer (`offer_declined` status).

Revision ID: 0031
Revises: 0030
Create Date: 2026-12-29

Frozen snapshot: does not import the application's table definitions.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0031"
down_revision: str | Sequence[str] | None = "0030"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "origination"
TABLE = "loan_applications"
OPEN = "status IN ('submitted', 'in_review')"

OLD_CONSTRAINTS = {
    "ck_loan_applications_status": (
        "status IN ('submitted', 'in_review', 'approved', 'offer_accepted', 'rejected',"
        " 'offer_expired')"
    ),
    "ck_loan_applications_status_matches_outcome": (
        f"{OPEN}"
        " OR (status IN ('approved', 'offer_accepted', 'offer_expired')"
        " AND decision_outcome = 'approve')"
        " OR (status = 'rejected' AND decision_outcome = 'reject')"
    ),
    "ck_loan_applications_offer_consistent": (
        "(offer IS NULL) = (offer_expires_at IS NULL)"
        " AND (offer IS NULL OR decision_outcome = 'approve')"
        " AND (status NOT IN ('offer_accepted', 'offer_expired') OR offer IS NOT NULL)"
    ),
}

NEW_CONSTRAINTS = {
    "ck_loan_applications_status": (
        "status IN ('submitted', 'in_review', 'approved', 'offer_accepted', 'offer_declined',"
        " 'rejected', 'offer_expired')"
    ),
    "ck_loan_applications_status_matches_outcome": (
        f"{OPEN}"
        " OR (status IN ('approved', 'offer_accepted', 'offer_expired', 'offer_declined')"
        " AND decision_outcome = 'approve')"
        " OR (status = 'rejected' AND decision_outcome = 'reject')"
    ),
    "ck_loan_applications_offer_consistent": (
        "(offer IS NULL) = (offer_expires_at IS NULL)"
        " AND (offer IS NULL OR decision_outcome = 'approve')"
        " AND (status NOT IN ('offer_accepted', 'offer_expired', 'offer_declined')"
        " OR offer IS NOT NULL)"
    ),
}


def upgrade() -> None:
    for name in OLD_CONSTRAINTS:
        op.drop_constraint(name, TABLE, schema=SCHEMA, type_="check")
    for name, condition in NEW_CONSTRAINTS.items():
        op.create_check_constraint(name, TABLE, condition, schema=SCHEMA)


def downgrade() -> None:
    """Only possible while no row has status 'offer_declined'."""
    for name in NEW_CONSTRAINTS:
        op.drop_constraint(name, TABLE, schema=SCHEMA, type_="check")
    for name, condition in OLD_CONSTRAINTS.items():
        op.create_check_constraint(name, TABLE, condition, schema=SCHEMA)
