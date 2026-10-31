"""onboarding profile, consents and optional documents (profile photo, income proof)

Revision ID: 0010
Revises: 0009
Create Date: 2026-10-31

Frozen snapshot: does not import the application's table definitions.

The borrower profile (nationality, district, address, employment, income) and the two new
consents live inside the existing `identity.accounts.onboarding` JSONB, so accounts need no DDL:
onboardings recorded before this revision simply have no `profile` key and load with
`profile = None` (the borrower is asked to onboard again to fill it in).

`identity_documents` gains the `profile_photo` and `income_proof` kinds. An income proof may be
a PDF stored as sent, so documents gain `content_type`, and width/height become NULL for PDFs.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0010"
down_revision: str | Sequence[str] | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMA = "identity"
TABLE = "identity_documents"
OLD_KINDS = "'id_front', 'id_back', 'selfie'"
KINDS = "'id_front', 'id_back', 'selfie', 'profile_photo', 'income_proof'"
SHAPE = (
    "size_bytes > 0 AND ("
    "(content_type = 'image/jpeg' AND coalesce(width, 0) > 0 AND coalesce(height, 0) > 0)"
    " OR (content_type = 'application/pdf' AND kind IN ('income_proof')"
    " AND width IS NULL AND height IS NULL))"
)


def upgrade() -> None:
    op.add_column(
        TABLE,
        sa.Column(
            "content_type",
            sa.String(32),
            nullable=False,
            server_default=sa.text("'image/jpeg'"),
        ),
        schema=SCHEMA,
    )
    op.alter_column(TABLE, "width", existing_type=sa.Integer(), nullable=True, schema=SCHEMA)
    op.alter_column(TABLE, "height", existing_type=sa.Integer(), nullable=True, schema=SCHEMA)
    op.drop_constraint("ck_identity_documents_positive", TABLE, type_="check", schema=SCHEMA)
    op.create_check_constraint("ck_identity_documents_shape", TABLE, SHAPE, schema=SCHEMA)
    op.drop_constraint("ck_identity_documents_kind", TABLE, type_="check", schema=SCHEMA)
    op.create_check_constraint(
        "ck_identity_documents_kind", TABLE, f"kind IN ({KINDS})", schema=SCHEMA
    )


def downgrade() -> None:
    bind = op.get_bind()
    newer = bind.execute(
        sa.text(
            f"SELECT count(*) FROM {SCHEMA}.{TABLE} "
            f"WHERE kind NOT IN ({OLD_KINDS}) OR content_type <> 'image/jpeg'"
        )
    ).scalar_one()
    if newer:
        raise RuntimeError(
            f"{newer} identity documents are profile photos, income proofs or PDFs; "
            "the 0009 schema cannot hold them"
        )
    op.drop_constraint("ck_identity_documents_kind", TABLE, type_="check", schema=SCHEMA)
    op.create_check_constraint(
        "ck_identity_documents_kind", TABLE, f"kind IN ({OLD_KINDS})", schema=SCHEMA
    )
    op.drop_constraint("ck_identity_documents_shape", TABLE, type_="check", schema=SCHEMA)
    op.create_check_constraint(
        "ck_identity_documents_positive",
        TABLE,
        "size_bytes > 0 AND width > 0 AND height > 0",
        schema=SCHEMA,
    )
    op.alter_column(TABLE, "height", existing_type=sa.Integer(), nullable=False, schema=SCHEMA)
    op.alter_column(TABLE, "width", existing_type=sa.Integer(), nullable=False, schema=SCHEMA)
    op.drop_column(TABLE, "content_type", schema=SCHEMA)
    # 0009 code rejects unknown consent kinds: drop the profile and the two new consents.
    op.execute(
        f"""
        UPDATE {SCHEMA}.accounts SET onboarding = (onboarding - 'profile') || jsonb_build_object(
            'consents',
            (SELECT coalesce(jsonb_agg(c), '[]'::jsonb)
               FROM jsonb_array_elements(onboarding -> 'consents') AS c
              WHERE c ->> 'kind' IN ('privacy_notice', 'credit_reference_check', 'marketing')))
        WHERE onboarding IS NOT NULL
        """
    )
