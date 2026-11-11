"""What a staff customer search means, independent of where accounts are stored.

One box searches by name or email, by phone number and by the end of the National ID number.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

QUERY_MAX_LENGTH = 100
_PHONE_PUNCTUATION = re.compile(r"[\s()+-]")
_NIN_PART = re.compile(r"(?=[A-Z]*[0-9])[A-Z0-9]{4,14}")  # NIN endings hold a digit


@dataclass(frozen=True, slots=True)
class CustomerQuery:
    """`text` matches part of a name or email (lower case); `phone_digits` part of a stored
    number (country code and leading zero removed); `nin_suffix` the end of a NIN."""

    text: str
    phone_digits: str | None
    nin_suffix: str | None

    @classmethod
    def parse(cls, raw: str | None) -> CustomerQuery | None:
        """None for a blank query (list everyone)."""
        text = " ".join(raw.split()).lower() if isinstance(raw, str) else ""
        if not text:
            return None
        text = text[:QUERY_MAX_LENGTH]
        digits = _PHONE_PUNCTUATION.sub("", text)
        phone: str | None = None
        if digits.isdigit() and len(digits) >= 3:
            local = digits
            if local.startswith("256") and len(local) > 3:
                local = local[3:]
            elif local.startswith("0") and len(local) > 1:
                local = local[1:]
            phone = local
        upper = text.upper().replace(" ", "")
        nin = upper if _NIN_PART.fullmatch(upper) else None
        return cls(text=text, phone_digits=phone, nin_suffix=nin)

    def matches(
        self,
        *,
        name: str | None,
        email: str | None,
        phones: tuple[str | None, ...],
        nin: str | None,
    ) -> bool:
        if any(value and self.text in value.lower() for value in (name, email)):
            return True
        if self.phone_digits and any(p and self.phone_digits in p for p in phones):
            return True
        return bool(self.nin_suffix and nin and nin.upper().endswith(self.nin_suffix))
