"""Clean text typed by people before any rule or database sees it (ADR 0022).

Shared because every context stores something a borrower or staff member typed. Standard library
only, like all domain code.
"""

from __future__ import annotations

import re
import unicodedata

from lending.shared.domain.model import DomainError

# Kept in free text: the joiner inside emoji sequences such as family or flag emoji.
_ZERO_WIDTH_JOINER = "‍"
_SPACES = re.compile(r"[^\S\n]+")  # whitespace other than a line break
_BLANK_LINES = re.compile(r"\n{3,}")
_NAME_PUNCTUATION = frozenset(" '\u2019-.")


class InvalidText(DomainError):
    """Text with characters or a length the field does not allow. Never echoes the input."""


def _reject_hidden(text: str, field: str, *, multiline: bool) -> None:
    for char in text:
        if multiline and char in ("\n", _ZERO_WIDTH_JOINER):
            continue
        if unicodedata.category(char) in ("Cc", "Cf"):
            raise InvalidText(f"{field} contains a character that is not allowed", field=field)


def clean_text(raw: str, *, field: str, high: int, low: int = 0, multiline: bool = False) -> str:
    """NFC-normalised text without control or format characters, whitespace tidied.

    Single-line text has every run of whitespace (line breaks too) collapsed to one space. Free
    text (`multiline=True`) keeps line breaks, at most one blank line in a row, and trims each
    line. Then the length must be `low` to `high` characters.
    """
    if not isinstance(raw, str):
        raise InvalidText(f"{field} must be text", field=field)
    text = unicodedata.normalize("NFC", raw)
    if multiline:
        text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\t", " ")
        _reject_hidden(text, field, multiline=True)
        lines = (_SPACES.sub(" ", line).strip() for line in text.split("\n"))
        text = _BLANK_LINES.sub("\n\n", "\n".join(lines)).strip()
    else:
        text = " ".join(text.split())  # also removes \t, \n, \r and other Unicode spaces
        _reject_hidden(text, field, multiline=False)
    if not low <= len(text) <= high:
        raise InvalidText(f"{field} must be {low} to {high} characters", field=field)
    return text


def clean_person_name(raw: str, *, field: str, low: int = 2, high: int = 100) -> str:
    """A person's name: letters (accented too), spaces, apostrophes, hyphens and dots."""
    name = clean_text(raw, field=field, low=low, high=high)
    letters = 0
    for char in name:
        if unicodedata.category(char).startswith("L"):
            letters += 1
        elif not (char in _NAME_PUNCTUATION or unicodedata.category(char).startswith("M")):
            raise InvalidText(
                f"{field} may contain only letters, spaces, apostrophes, hyphens and dots",
                field=field,
            )
    if not unicodedata.category(name[0]).startswith("L") or letters < 2:
        raise InvalidText(f"{field} must start with a letter", field=field)
    return name
