"""Re-encode uploaded ID images with Pillow so no metadata survives (ADR 0006).

The image is decoded only as the format its magic bytes announced, orientation from EXIF is
applied to the pixels, and a fresh RGB JPEG is written without EXIF, GPS, XMP, ICC profiles or
comments. Images over `MAX_PIXELS` are refused before decoding (decompression bombs).
"""

from __future__ import annotations

import io
import warnings

from PIL import Image, ImageOps, UnidentifiedImageError

from lending.identity.application.errors import UnsupportedImage
from lending.identity.application.ports import SanitizedImage
from lending.identity.domain.verification import ImageType

MAX_PIXELS = 40_000_000
JPEG_QUALITY = 90
_FORMATS = {ImageType.JPEG: "JPEG", ImageType.PNG: "PNG", ImageType.WEBP: "WEBP"}


class PillowImageSanitizer:
    def __init__(self, *, max_pixels: int = MAX_PIXELS, quality: int = JPEG_QUALITY) -> None:
        self._max_pixels = max_pixels
        self._quality = quality

    def sanitize(self, data: bytes, image_type: ImageType) -> SanitizedImage:
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("error", Image.DecompressionBombWarning)
                with Image.open(io.BytesIO(data), formats=[_FORMATS[image_type]]) as image:
                    if image.width * image.height > self._max_pixels:
                        raise UnsupportedImage("the image has too many pixels")
                    image.load()
                    upright = ImageOps.exif_transpose(image)
                    clean = upright.convert("RGB")
        except UnsupportedImage:
            raise
        except (
            UnidentifiedImageError,
            Image.DecompressionBombError,
            Image.DecompressionBombWarning,
            OSError,
            ValueError,
            SyntaxError,
        ):
            raise UnsupportedImage("the file is not a readable JPEG, PNG or WebP image") from None
        # A new image built from raw pixels carries no `info` (EXIF, ICC, comments) at all.
        pixels = Image.frombytes("RGB", clean.size, clean.tobytes())
        out = io.BytesIO()
        pixels.save(out, format="JPEG", quality=self._quality, optimize=True)
        return SanitizedImage(jpeg=out.getvalue(), width=pixels.width, height=pixels.height)
