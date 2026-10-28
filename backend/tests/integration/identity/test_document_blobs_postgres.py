"""Migration 0008 and `PostgresDocumentStore`: encrypted ID images that survive restarts."""

from __future__ import annotations

from collections.abc import Iterator
from uuid import uuid4

import pytest

pytest.importorskip("testcontainers.postgres")

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from cryptography.fernet import Fernet
from sqlalchemy import Engine, inspect, text
from sqlalchemy.exc import IntegrityError

from lending.identity.application.errors import DocumentUnreadable
from lending.identity.infrastructure.documents import (
    EncryptedDocumentStore,
    PostgresDocumentStore,
)
from lending.identity.infrastructure.postgres import document_blobs, metadata
from lending.origination.infrastructure.postgres import create_origination_engine
from tests.integration.conftest import alembic_config, truncate_all
from tests.support_kyc import image_bytes

pytestmark = pytest.mark.postgres


def new_key() -> str:
    return f"{uuid4()}/{uuid4()}"


@pytest.fixture
def store(engine: Engine) -> Iterator[PostgresDocumentStore]:
    truncate_all(engine)
    yield PostgresDocumentStore(engine)
    truncate_all(engine)


def stored_rows(engine: Engine) -> list[tuple[str, bytes]]:
    with engine.connect() as conn:
        rows = conn.execute(text("SELECT storage_key, ciphertext FROM identity.document_blobs"))
        return [(r.storage_key, bytes(r.ciphertext)) for r in rows]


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
    assert "document_blobs" in inspect(engine).get_table_names(schema="identity")


def test_put_get_delete_round_trip(store: PostgresDocumentStore) -> None:
    key = new_key()
    assert store.get(key) is None
    store.put(key, b"first")
    assert store.get(key) == b"first"
    store.put(key, b"second")  # replacing a blob is an upsert, not a conflict
    assert store.get(key) == b"second"
    store.delete(key)
    assert store.get(key) is None
    store.delete(key)  # a missing key is not an error


@pytest.mark.parametrize("key", ["../etc/passwd", "abc", f"{uuid4()}/{uuid4()}/x", ""])
def test_invalid_keys_are_refused_before_the_database(
    store: PostgresDocumentStore, key: str
) -> None:
    with pytest.raises(ValueError, match="invalid document key"):
        store.put(key, b"data")
    with pytest.raises(ValueError, match="invalid document key"):
        store.get(key)


def test_table_refuses_bad_keys_and_empty_blobs(
    engine: Engine, store: PostgresDocumentStore
) -> None:
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(document_blobs.insert().values(storage_key="not-a-key", ciphertext=b"x"))
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(document_blobs.insert().values(storage_key=new_key(), ciphertext=b""))


def test_encrypted_images_are_ciphertext_in_the_table(
    engine: Engine, store: PostgresDocumentStore
) -> None:
    key, photo = new_key(), image_bytes()
    EncryptedDocumentStore(store, Fernet.generate_key()).put(key, photo)
    [(stored_key, ciphertext)] = stored_rows(engine)
    assert stored_key == key
    assert not ciphertext.startswith(b"\xff\xd8")
    assert photo not in ciphertext


def test_images_survive_a_restart(engine: Engine, store: PostgresDocumentStore) -> None:
    """A new process (new engine, new store, same key) reads what the old one wrote."""
    fernet_key = Fernet.generate_key()
    key, photo = new_key(), image_bytes()
    EncryptedDocumentStore(store, fernet_key).put(key, photo)

    restarted = create_origination_engine(engine.url.render_as_string(hide_password=False))
    try:
        reader = EncryptedDocumentStore(PostgresDocumentStore(restarted), fernet_key)
        assert reader.get(key) == photo
        # The wrong key cannot read it: the image stays encrypted at rest.
        wrong = EncryptedDocumentStore(PostgresDocumentStore(restarted), Fernet.generate_key())
        with pytest.raises(DocumentUnreadable):
            wrong.get(key)
    finally:
        restarted.dispose()


def test_0008_downgrades_and_upgrades(engine: Engine, store: PostgresDocumentStore) -> None:
    from alembic import command

    config = alembic_config(engine.url.render_as_string(hide_password=False))
    command.downgrade(config, "0007")  # type: ignore[arg-type]
    try:
        assert "document_blobs" not in inspect(engine).get_table_names(schema="identity")
    finally:
        command.upgrade(config, "head")  # type: ignore[arg-type]
    store.put(new_key(), b"after the round trip")
    assert len(stored_rows(engine)) == 1


def test_0008_downgrade_refuses_while_images_are_stored(
    engine: Engine, store: PostgresDocumentStore
) -> None:
    from alembic import command

    key = new_key()
    store.put(key, b"ciphertext")
    config = alembic_config(engine.url.render_as_string(hide_password=False))
    try:
        with pytest.raises(RuntimeError, match="still holds ID images"):
            command.downgrade(config, "0007")  # type: ignore[arg-type]
        assert store.get(key) == b"ciphertext"
        assert "document_blobs" in inspect(engine).get_table_names(schema="identity")
    finally:
        # Later migrations were undone on the way down; restore head for the next tests.
        command.upgrade(config, "head")  # type: ignore[arg-type]
