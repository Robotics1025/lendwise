"""Document stores for ID images: in memory (tests), filesystem (development), PostgreSQL
(hosted containers without a persistent disk), and a Fernet wrapper that encrypts every blob at
rest (key from `KYC_ENCRYPTION_KEY`, ADR 0006).

Compose them as `EncryptedDocumentStore(FilesystemDocumentStore(dir), key)` or
`EncryptedDocumentStore(PostgresDocumentStore(engine), key)`; the inner store only ever sees
ciphertext.
"""

from __future__ import annotations

import os
import re
import tempfile
import threading
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import Engine, delete, select
from sqlalchemy.dialects.postgresql import insert

from lending.identity.application.errors import DocumentUnreadable
from lending.identity.application.ports import DocumentStore
from lending.identity.infrastructure.postgres import document_blobs

# "<account uuid>/<document uuid>": no dots or separators beyond the one slash, so a key can
# never point outside the storage directory.
KEY = re.compile(
    r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"
)


def check_key(key: str) -> str:
    if not KEY.fullmatch(key):
        raise ValueError(f"invalid document key {key!r}")
    return key


class InMemoryDocumentStore:
    def __init__(self) -> None:
        self.blobs: dict[str, bytes] = {}
        self._lock = threading.Lock()

    def put(self, key: str, data: bytes) -> None:
        with self._lock:
            self.blobs[check_key(key)] = bytes(data)

    def get(self, key: str) -> bytes | None:
        with self._lock:
            return self.blobs.get(check_key(key))

    def delete(self, key: str) -> None:
        with self._lock:
            self.blobs.pop(check_key(key), None)


class FilesystemDocumentStore:
    """One file per blob under `root` (`KYC_STORAGE_DIR`), owner-only permissions."""

    def __init__(self, root: Path) -> None:
        self._root = root

    def _path(self, key: str) -> Path:
        return self._root / check_key(key)

    def put(self, key: str, data: bytes) -> None:
        path = self._path(key)
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".upload-")
        try:
            with os.fdopen(fd, "wb") as handle:
                handle.write(data)
                handle.flush()
                os.fsync(handle.fileno())
            os.chmod(tmp, 0o600)
            os.replace(tmp, path)
        except BaseException:
            Path(tmp).unlink(missing_ok=True)
            raise

    def get(self, key: str) -> bytes | None:
        try:
            return self._path(key).read_bytes()
        except FileNotFoundError:
            return None

    def delete(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)


class PostgresDocumentStore:
    """One row per blob in `identity.document_blobs` (migration 0008).

    Each call is its own short transaction, like a file write: the blob is stored before the
    verification's metadata row is committed, and an orphan blob is harmless (it is unreferenced
    ciphertext). Wrap it in `EncryptedDocumentStore`; it stores whatever bytes it is given.
    """

    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def put(self, key: str, data: bytes) -> None:
        statement = insert(document_blobs).values(storage_key=check_key(key), ciphertext=data)
        statement = statement.on_conflict_do_update(
            index_elements=[document_blobs.c.storage_key],
            set_={
                "ciphertext": statement.excluded.ciphertext,
                "stored_at": statement.excluded.stored_at,
            },
        )
        with self._engine.begin() as conn:
            conn.execute(statement)

    def get(self, key: str) -> bytes | None:
        query = select(document_blobs.c.ciphertext).where(
            document_blobs.c.storage_key == check_key(key)
        )
        with self._engine.connect() as conn:
            value = conn.execute(query).scalar_one_or_none()
        return None if value is None else bytes(value)

    def delete(self, key: str) -> None:
        with self._engine.begin() as conn:
            conn.execute(
                delete(document_blobs).where(document_blobs.c.storage_key == check_key(key))
            )


class EncryptedDocumentStore:
    """Encrypts with Fernet (AES-128-CBC + HMAC-SHA256) before the inner store sees a byte."""

    def __init__(self, inner: DocumentStore, key: bytes | str) -> None:
        self._inner = inner
        self._fernet = Fernet(key)

    def put(self, key: str, data: bytes) -> None:
        self._inner.put(key, self._fernet.encrypt(data))

    def get(self, key: str) -> bytes | None:
        token = self._inner.get(key)
        if token is None:
            return None
        try:
            return self._fernet.decrypt(token)
        except InvalidToken:
            raise DocumentUnreadable(
                "the stored image cannot be decrypted with the current KYC_ENCRYPTION_KEY"
            ) from None

    def delete(self, key: str) -> None:
        self._inner.delete(key)


def generate_key() -> str:
    return Fernet.generate_key().decode()
