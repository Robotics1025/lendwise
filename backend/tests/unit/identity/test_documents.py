"""Image re-encoding (metadata stripping) and encrypted document storage (ADR 0006)."""

from __future__ import annotations

import io
import stat
from pathlib import Path
from uuid import uuid4

import pytest
from cryptography.fernet import Fernet
from PIL import Image

from lending.identity.application.errors import DocumentUnreadable, UnsupportedImage
from lending.identity.domain.verification import ImageType
from lending.identity.infrastructure.documents import (
    EncryptedDocumentStore,
    FilesystemDocumentStore,
    InMemoryDocumentStore,
)
from lending.identity.infrastructure.images import PillowImageSanitizer
from tests.support_kyc import CAMERA_MAKE_TAG, GPS_TAG, image_bytes

KEY = f"{uuid4()}/{uuid4()}"


def opened(data: bytes) -> Image.Image:
    return Image.open(io.BytesIO(data))


# --- Re-encoding ---------------------------------------------------------------------------


def test_exif_and_gps_are_removed() -> None:
    original = image_bytes(exif=True)
    exif = opened(original).getexif()
    assert exif[CAMERA_MAKE_TAG] == "TestCam" and GPS_TAG in exif

    clean = PillowImageSanitizer().sanitize(original, ImageType.JPEG)

    image = opened(clean.jpeg)
    assert image.format == "JPEG"
    assert len(image.getexif()) == 0
    assert "exif" not in image.info and "icc_profile" not in image.info
    assert b"TestCam" not in clean.jpeg and b"Exif" not in clean.jpeg


@pytest.mark.parametrize("fmt", ["PNG", "WEBP"])
def test_png_and_webp_become_jpeg(fmt: str) -> None:
    data = image_bytes(fmt, (900, 700))
    clean = PillowImageSanitizer().sanitize(data, ImageType(fmt.lower()))
    assert opened(clean.jpeg).format == "JPEG"
    assert (clean.width, clean.height) == (900, 700)


def test_transparent_png_is_flattened_to_rgb() -> None:
    out = io.BytesIO()
    Image.new("RGBA", (700, 700), (0, 0, 0, 0)).save(out, format="PNG")
    clean = PillowImageSanitizer().sanitize(out.getvalue(), ImageType.PNG)
    assert opened(clean.jpeg).mode == "RGB"


def test_exif_orientation_is_applied_to_the_pixels() -> None:
    out = io.BytesIO()
    exif = Image.Exif()
    exif[0x0112] = 6  # rotate 90 degrees clockwise on display
    Image.new("RGB", (800, 600)).save(out, format="JPEG", exif=exif.tobytes())
    clean = PillowImageSanitizer().sanitize(out.getvalue(), ImageType.JPEG)
    assert (clean.width, clean.height) == (600, 800)


def test_bytes_are_decoded_only_as_the_detected_format() -> None:
    with pytest.raises(UnsupportedImage):
        PillowImageSanitizer().sanitize(image_bytes("PNG"), ImageType.JPEG)


def test_truncated_or_garbage_images_are_unsupported() -> None:
    with pytest.raises(UnsupportedImage):
        PillowImageSanitizer().sanitize(b"\xff\xd8\xff" + b"\x00" * 200, ImageType.JPEG)
    with pytest.raises(UnsupportedImage):
        PillowImageSanitizer().sanitize(image_bytes()[:400], ImageType.JPEG)


def test_images_with_too_many_pixels_are_refused_before_decoding() -> None:
    with pytest.raises(UnsupportedImage, match="pixels"):
        PillowImageSanitizer(max_pixels=1000).sanitize(image_bytes(), ImageType.JPEG)


# --- Storage -------------------------------------------------------------------------------


def test_encrypted_store_keeps_only_ciphertext() -> None:
    raw = InMemoryDocumentStore()
    store = EncryptedDocumentStore(raw, Fernet.generate_key())
    plain = image_bytes()

    store.put(KEY, plain)

    assert raw.blobs[KEY] != plain and plain not in raw.blobs[KEY]
    assert not raw.blobs[KEY].startswith(b"\xff\xd8")
    assert store.get(KEY) == plain
    store.delete(KEY)
    assert store.get(KEY) is None


def test_wrong_key_cannot_read_images() -> None:
    raw = InMemoryDocumentStore()
    EncryptedDocumentStore(raw, Fernet.generate_key()).put(KEY, b"secret")
    with pytest.raises(DocumentUnreadable):
        EncryptedDocumentStore(raw, Fernet.generate_key()).get(KEY)


def test_filesystem_store_writes_owner_only_files(tmp_path: Path) -> None:
    store = FilesystemDocumentStore(tmp_path / "kyc")
    store.put(KEY, b"ciphertext")

    path = tmp_path / "kyc" / KEY
    assert path.read_bytes() == b"ciphertext"
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    assert stat.S_IMODE(path.parent.stat().st_mode) == 0o700
    assert store.get(KEY) == b"ciphertext"
    store.delete(KEY)
    store.delete(KEY)  # deleting twice is fine
    assert store.get(KEY) is None
    assert [p.name for p in path.parent.iterdir()] == []  # no temporary files left


@pytest.mark.parametrize(
    "key", ["../etc/passwd", f"{uuid4()}/../../x", "/abs/path", f"{uuid4()}", f"{uuid4()}/x.jpg"]
)
def test_keys_cannot_escape_the_storage_directory(tmp_path: Path, key: str) -> None:
    store = FilesystemDocumentStore(tmp_path)
    with pytest.raises(ValueError, match="invalid document key"):
        store.put(key, b"x")
    with pytest.raises(ValueError, match="invalid document key"):
        store.get(key)
