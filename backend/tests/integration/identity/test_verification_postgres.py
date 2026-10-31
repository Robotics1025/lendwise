"""Migrations 0004, 0010, 0011, 0012: the schema matches the adapter, guards rows, rolls back."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import pytest

pytest.importorskip("testcontainers.postgres")

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Engine, inspect, text
from sqlalchemy.exc import IntegrityError

from lending.identity.domain.account import (
    CodePurpose,
    EmailCode,
    TokenPurpose,
    VerificationToken,
)
from lending.identity.infrastructure.postgres import (
    PostgresIdentityStore,
    accounts,
    identity_documents,
    identity_verifications,
    metadata,
)
from tests.integration.conftest import alembic_config, truncate_all

pytestmark = pytest.mark.postgres
AT = datetime(2026, 10, 1, 9, 0, tzinfo=UTC)
KYC_TABLES = {"identity_verifications", "identity_documents", "audit_log", "idempotency_keys"}


@pytest.fixture
def account_id(engine: Engine) -> Iterator[UUID]:
    truncate_all(engine)
    key = uuid4()
    with engine.begin() as conn:
        conn.execute(
            accounts.insert().values(
                id=key,
                email="amina@example.com",
                email_verified=True,
                roles=["borrower"],
                created_at=AT,
                version=1,
            )
        )
    yield key
    truncate_all(engine)


def test_schema_matches_adapter_tables(engine: Engine) -> None:
    with engine.connect() as conn:
        context = MigrationContext.configure(
            conn,
            opts={
                "include_schemas": True,
                "include_name": lambda name, type_, _: type_ != "schema" or name == "identity",
            },
        )
        assert compare_metadata(context, metadata) == []


def _row(account_id: UUID, **overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "account_id": account_id,
        "status": "pending",
        "nin": "CF90012345678A",
        "card_number": "012345678",
        "date_of_birth": date(1990, 5, 17),
        "submitted_at": AT,
        "version": 1,
    }
    row.update(overrides)
    return row


def test_valid_row_is_accepted(engine: Engine, account_id: UUID) -> None:
    with engine.begin() as conn:
        conn.execute(identity_verifications.insert().values(**_row(account_id)))


@pytest.mark.parametrize(
    "overrides",
    [
        {"status": "approved"},
        {"nin": "cm90012345678a"},
        {"card_number": "12345"},
        {"nin": None},  # details are stored all together or not at all
        {"version": 0},
        {"submitted_at": None},  # pending without a submission
        {"status": "verified"},  # verified without a review
        {
            "status": "verified",
            "review_outcome": "reject",
            "review_reason_code": "ID_UNREADABLE",
            "review_note": "",
            "reviewed_by": "officer-1",
            "reviewed_at": AT,
        },
        {"status": "rejected", "review_outcome": "reject"},  # partial review record
    ],
)
def test_schema_rejects_invalid_rows(
    engine: Engine, account_id: UUID, overrides: dict[str, Any]
) -> None:
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(identity_verifications.insert().values(**_row(account_id, **overrides)))


def test_unknown_document_kind_is_rejected(engine: Engine, account_id: UUID) -> None:
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(
            identity_documents.insert().values(
                account_id=account_id,
                kind="passport",
                storage_key=f"{account_id}/{uuid4()}",
                uploaded_at=AT,
                size_bytes=10,
                width=800,
                height=600,
                sha256="0" * 64,
            )
        )


def _document(account_id: UUID, **overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "account_id": account_id,
        "kind": "income_proof",
        "storage_key": f"{account_id}/{uuid4()}",
        "uploaded_at": AT,
        "size_bytes": 10,
        "width": None,
        "height": None,
        "sha256": "0" * 64,
        "content_type": "application/pdf",
    }
    row.update(overrides)
    return row


@pytest.mark.parametrize(
    "overrides",
    [
        {},
        {"kind": "profile_photo", "content_type": "image/jpeg", "width": 800, "height": 600},
        {"kind": "income_proof", "content_type": "image/jpeg", "width": 800, "height": 600},
    ],
)
def test_new_document_kinds_are_accepted(
    engine: Engine, account_id: UUID, overrides: dict[str, Any]
) -> None:
    with engine.begin() as conn:
        conn.execute(identity_documents.insert().values(**_document(account_id, **overrides)))


@pytest.mark.parametrize(
    "overrides",
    [
        {"kind": "id_front"},  # only an income proof may be a PDF
        {"width": 800, "height": 600},  # a PDF has no dimensions
        {"content_type": "image/jpeg"},  # an image needs dimensions
        {"content_type": "image/png", "width": 800, "height": 600},
        {"size_bytes": 0},
    ],
)
def test_document_shape_is_guarded(
    engine: Engine, account_id: UUID, overrides: dict[str, Any]
) -> None:
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(identity_documents.insert().values(**_document(account_id, **overrides)))


def test_an_onboarding_from_before_0010_loads_without_profile(
    engine: Engine, account_id: UUID
) -> None:
    legacy = {
        "full_name": "Amina Nakato",
        "mobile_money_number": "256772123456",
        "completed_at": AT.isoformat(),
        "consents": [
            {
                "kind": kind,
                "granted": kind != "marketing",
                "recorded_at": AT.isoformat(),
                "notice_version": f"{kind}-v1",
            }
            for kind in ("privacy_notice", "credit_reference_check", "marketing")
        ],
    }
    with engine.begin() as conn:
        conn.execute(accounts.update().where(accounts.c.id == account_id).values(onboarding=legacy))
    with PostgresIdentityStore(engine).unit_of_work() as uow:
        account = uow.accounts.get(account_id)
    assert account is not None and account.onboarding is not None
    assert account.onboarding_completed and account.onboarding.profile is None


def test_0010_downgrades_and_upgrades(engine: Engine, account_id: UUID) -> None:
    from alembic import command

    config = alembic_config(engine.url.render_as_string(hide_password=False))
    with engine.begin() as conn:
        conn.execute(
            identity_documents.insert().values(
                **_document(
                    account_id, kind="id_front", content_type="image/jpeg", width=8, height=6
                )
            )
        )
    command.downgrade(config, "0009")  # type: ignore[arg-type]
    try:
        columns = {c["name"] for c in inspect(engine).get_columns("identity_documents", "identity")}
        assert "content_type" not in columns
        with engine.connect() as conn:
            count = conn.execute(
                text("SELECT count(*) FROM identity.identity_documents")
            ).scalar_one()
        assert count == 1
    finally:
        command.upgrade(config, "head")  # type: ignore[arg-type]


def test_0010_downgrade_refuses_documents_the_old_schema_cannot_hold(
    engine: Engine, account_id: UUID
) -> None:
    from alembic import command

    config = alembic_config(engine.url.render_as_string(hide_password=False))
    with engine.begin() as conn:
        conn.execute(identity_documents.insert().values(**_document(account_id)))
    try:
        with pytest.raises(RuntimeError, match="income proofs or PDFs"):
            command.downgrade(config, "0009")  # type: ignore[arg-type]
        with engine.connect() as conn:
            version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
        assert version == "0010"  # later migrations were undone; 0010 refused and rolled back
    finally:
        command.upgrade(config, "head")  # type: ignore[arg-type]


def test_0004_downgrades_and_upgrades(engine: Engine, account_id: UUID) -> None:
    from alembic import command

    config = alembic_config(engine.url.render_as_string(hide_password=False))
    command.downgrade(config, "0003")  # type: ignore[arg-type]
    try:
        tables = set(inspect(engine).get_table_names(schema="identity"))
        assert not tables & KYC_TABLES
        # Accounts written before 0004 survive the round trip.
        with engine.connect() as conn:
            count = conn.execute(text("SELECT count(*) FROM identity.accounts")).scalar_one()
        assert count == 1
    finally:
        command.upgrade(config, "head")  # type: ignore[arg-type]
    assert set(inspect(engine).get_table_names(schema="identity")) >= KYC_TABLES


# --- Migration 0011: email sign-up codes ----------------------------------------------------


@pytest.mark.parametrize(
    "values",
    [
        {"email_code_digest": "0" * 64},  # all four together or none
        {
            "email_code_digest": "0" * 64,
            "email_code_issued_at": AT,
            "email_code_expires_at": AT,  # must expire after issue
            "email_code_attempts": 0,
            "email_code_purpose": "verify_email",
        },
        {
            "email_code_digest": "0" * 64,
            "email_code_issued_at": AT,
            "email_code_expires_at": AT + timedelta(minutes=15),
            "email_code_attempts": 6,
            "email_code_purpose": "verify_email",
        },
        {  # a code needs a purpose (migration 0012)
            "email_code_digest": "0" * 64,
            "email_code_issued_at": AT,
            "email_code_expires_at": AT + timedelta(minutes=15),
            "email_code_attempts": 0,
        },
        {
            "email_code_digest": "0" * 64,
            "email_code_issued_at": AT,
            "email_code_expires_at": AT + timedelta(minutes=15),
            "email_code_attempts": 0,
            "email_code_purpose": "reset_mfa",
        },
        {"email_code_purpose": "verify_email"},  # a purpose without a code
    ],
)
def test_email_code_columns_are_guarded(
    engine: Engine, account_id: UUID, values: dict[str, Any]
) -> None:
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(accounts.update().where(accounts.c.id == account_id).values(**values))


def test_0011_downgrades_and_upgrades(engine: Engine, account_id: UUID) -> None:
    from alembic import command

    config = alembic_config(engine.url.render_as_string(hide_password=False))
    command.downgrade(config, "0010")  # type: ignore[arg-type]
    try:
        columns = {c["name"] for c in inspect(engine).get_columns("accounts", "identity")}
        assert not {c for c in columns if c.startswith("email_code")}
    finally:
        command.upgrade(config, "head")  # type: ignore[arg-type]
    columns = {c["name"] for c in inspect(engine).get_columns("accounts", "identity")}
    assert "email_code_attempts" in columns


# --- Migration 0012: password reset -----------------------------------------------------------


@pytest.mark.parametrize("purpose", list(CodePurpose))
def test_an_email_code_round_trips_with_its_purpose(
    engine: Engine, account_id: UUID, purpose: CodePurpose
) -> None:
    store = PostgresIdentityStore(engine)
    with store.unit_of_work() as uow:
        account = uow.accounts.get(account_id)
        assert account is not None
        account.issue_email_code("e" * 64, AT, purpose)
        account.redeem_email_code("f" * 64, AT, purpose)  # one wrong guess
        uow.accounts.update(account)
        uow.commit()
    with store.unit_of_work() as uow:
        loaded = uow.accounts.get(account_id)
    assert loaded is not None
    assert loaded.email_code == EmailCode("e" * 64, AT, AT + timedelta(minutes=15), 1, purpose)


def test_a_reset_token_round_trips(engine: Engine, account_id: UUID) -> None:
    store = PostgresIdentityStore(engine)
    token = VerificationToken.issue("a" * 64, account_id, AT, TokenPurpose.RESET_PASSWORD)
    with store.unit_of_work() as uow:
        uow.tokens.add(token)
        uow.commit()
    with store.unit_of_work() as uow:
        assert uow.tokens.get(token.token_hash) == token


def test_0012_downgrades_and_upgrades(engine: Engine, account_id: UUID) -> None:
    from alembic import command

    store = PostgresIdentityStore(engine)
    with store.unit_of_work() as uow:
        account = uow.accounts.get(account_id)
        assert account is not None
        account.issue_email_code("e" * 64, AT, CodePurpose.RESET_PASSWORD)
        uow.accounts.update(account)
        uow.tokens.add(
            VerificationToken.issue("a" * 64, account_id, AT, TokenPurpose.RESET_PASSWORD)
        )
        uow.commit()
    config = alembic_config(engine.url.render_as_string(hide_password=False))
    command.downgrade(config, "0011")  # type: ignore[arg-type]
    try:
        columns = {c["name"] for c in inspect(engine).get_columns("accounts", "identity")}
        assert "email_code_purpose" not in columns
        with engine.connect() as conn:
            # Recovery codes and reset tokens cannot be told apart in 0011: they are dropped.
            digest_ = conn.execute(
                text("SELECT email_code_digest FROM identity.accounts WHERE id = :id"),
                {"id": account_id},
            ).scalar_one()
            tokens = conn.execute(
                text("SELECT count(*) FROM identity.email_verification_tokens")
            ).scalar_one()
        assert (digest_, tokens) == (None, 0)
    finally:
        command.upgrade(config, "head")  # type: ignore[arg-type]
    columns = {c["name"] for c in inspect(engine).get_columns("accounts", "identity")}
    assert "email_code_purpose" in columns
