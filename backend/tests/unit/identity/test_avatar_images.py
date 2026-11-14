"""Avatar images are re-encoded, metadata-free, centre-cropped 512x512 JPEGs (ADR 0021)."""

from __future__ import annotations

import io

import pytest
from PIL import Image

from lending.identity.application.errors import ImageTooSmall, UnsupportedImage
from lending.identity.domain.verification import ImageType
from lending.identity.infrastructure.images import PillowImageSanitizer
from tests.support_kyc import CAMERA_MAKE_TAG, GPS_TAG, image_bytes


def decoded(jpeg: bytes) -> Image.Image:
    image = Image.open(io.BytesIO(jpeg))
    image.load()
    return image


@pytest.mark.parametrize(
    ("fmt", "kind"), [("JPEG", ImageType.JPEG), ("PNG", ImageType.PNG), ("WEBP", ImageType.WEBP)]
)
def test_every_format_becomes_a_512_square_jpeg(fmt: str, kind: ImageType) -> None:
    result = PillowImageSanitizer().square(image_bytes(fmt, (800, 600)), kind)
    image = decoded(result.jpeg)
    assert image.format == "JPEG"
    assert (result.width, result.height) == (512, 512) == image.size


def test_metadata_is_stripped() -> None:
    result = PillowImageSanitizer().square(image_bytes("JPEG", exif=True), ImageType.JPEG)
    exif = decoded(result.jpeg).getexif()
    assert CAMERA_MAKE_TAG not in exif
    assert GPS_TAG not in exif


def test_the_centre_is_kept_when_cropping() -> None:
    # A wide image: red left third, green middle, blue right third.
    image = Image.new("RGB", (900, 300), (255, 0, 0))
    image.paste((0, 255, 0), (300, 0, 600, 300))
    image.paste((0, 0, 255), (600, 0, 900, 300))
    out = io.BytesIO()
    image.save(out, format="PNG")
    result = decoded(PillowImageSanitizer().square(out.getvalue(), ImageType.PNG).jpeg)
    red, green, blue = result.convert("RGB").getpixel((256, 256))  # type: ignore[misc]
    assert green > 200 and red < 60 and blue < 60


def test_a_small_image_is_refused() -> None:
    with pytest.raises(ImageTooSmall):
        PillowImageSanitizer().square(image_bytes("JPEG", (400, 127)), ImageType.JPEG)


def test_the_minimum_short_side_is_accepted() -> None:
    result = PillowImageSanitizer().square(image_bytes("JPEG", (128, 300)), ImageType.JPEG)
    assert (result.width, result.height) == (512, 512)


def test_too_many_pixels_is_refused_before_decoding() -> None:
    sanitizer = PillowImageSanitizer(max_pixels=100 * 100)
    with pytest.raises(UnsupportedImage):
        sanitizer.square(image_bytes("PNG", (200, 200)), ImageType.PNG)


def test_bytes_that_do_not_decode_are_refused() -> None:
    with pytest.raises(UnsupportedImage):
        PillowImageSanitizer().square(b"\xff\xd8\xff" + b"not really a jpeg", ImageType.JPEG)
