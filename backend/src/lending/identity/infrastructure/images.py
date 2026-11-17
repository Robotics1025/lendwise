"""Re-encode uploaded ID images with Pillow so no metadata survives (ADR 0006).

The image is decoded only as the format its magic bytes announced, orientation from EXIF is
applied to the pixels, and a fresh RGB JPEG is written without EXIF, GPS, XMP, ICC profiles or
comments. Images over `MAX_PIXELS` are refused before decoding (decompression bombs).

`square` does the same for a borrower's avatar (ADR 0021), then centre-crops it to a square of
`AVATAR_SIDE_PX` and writes it at `AVATAR_QUALITY`.
"""

from __future__ import annotations

import io
import warnings

from PIL import Image, ImageOps, UnidentifiedImageError

from lending.identity.application.errors import ImageTooSmall, UnsupportedImage
from lending.identity.application.ports import SanitizedImage
from lending.identity.domain.avatar import AVATAR_MIN_SHORT_SIDE_PX, AVATAR_SIDE_PX
from lending.identity.domain.verification import ImageType

MAX_PIXELS = 40_000_000
JPEG_QUALITY = 90
AVATAR_QUALITY = 85
_FORMATS = {ImageType.JPEG: "JPEG", ImageType.PNG: "PNG", ImageType.WEBP: "WEBP"}


class PillowImageSanitizer:
    def __init__(self, *, max_pixels: int = MAX_PIXELS, quality: int = JPEG_QUALITY) -> None:
        self._max_pixels = max_pixels
        self._quality = quality

    def sanitize(self, data: bytes, image_type: ImageType) -> SanitizedImage:
        return self._encode(self._decode(data, image_type), self._quality)

    def square(self, data: bytes, image_type: ImageType) -> SanitizedImage:
        """A clean, centre-cropped `AVATAR_SIDE_PX` square JPEG of an avatar."""
        clean = self._decode(data, image_type)
        if min(clean.size) < AVATAR_MIN_SHORT_SIDE_PX:
            raise ImageTooSmall(
                f"the short side of the image must be at least {AVATAR_MIN_SHORT_SIDE_PX} px"
            )
        side = (AVATAR_SIDE_PX, AVATAR_SIDE_PX)
        cropped = ImageOps.fit(clean, side, method=Image.Resampling.LANCZOS)
        return self._encode(cropped, AVATAR_QUALITY)

    def _decode(self, data: bytes, image_type: ImageType) -> Image.Image:
        """The upright RGB pixels of `data`, decoded only as `image_type`."""
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("error", Image.DecompressionBombWarning)
                with Image.open(io.BytesIO(data), formats=[_FORMATS[image_type]]) as image:
                    if image.width * image.height > self._max_pixels:
                        raise UnsupportedImage("the image has too many pixels")
                    image.load()
                    upright = ImageOps.exif_transpose(image)
                    return upright.convert("RGB")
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

    @staticmethod
    def _encode(clean: Image.Image, quality: int) -> SanitizedImage:
        # A new image built from raw pixels carries no `info` (EXIF, ICC, comments) at all.
        pixels = Image.frombytes("RGB", clean.size, clean.tobytes())
        out = io.BytesIO()
        pixels.save(out, format="JPEG", quality=quality, optimize=True)
        return SanitizedImage(jpeg=out.getvalue(), width=pixels.width, height=pixels.height)
