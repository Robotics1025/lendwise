"""Shared text cleaning (ADR 0022): NFC, no control or format characters, tidy whitespace."""

from __future__ import annotations

import pytest

from lending.shared.domain.model import DomainError
from lending.shared.domain.text import InvalidText, clean_person_name, clean_text


def test_collapses_whitespace_and_trims() -> None:
    assert clean_text("  Plot  12\u00a0 Kira   Road ", field="address", high=200) == (
        "Plot 12 Kira Road"
    )


def test_normalises_to_nfc() -> None:
    decomposed = "Mbarará"  # combining acute accent
    assert clean_text(decomposed, field="address", high=50) == "Mbarará"


@pytest.mark.parametrize(
    "bad",
    ["a\x00b", "a\x07b", "a‮b", "a​b", "a﻿b", "a\x1bb", "a\x7fb"],
)
def test_rejects_control_and_format_characters(bad: str) -> None:
    with pytest.raises(InvalidText) as caught:
        clean_text(bad, field="address", high=50)
    assert caught.value.field == "address"
    assert "\x00" not in str(caught.value)
    assert isinstance(caught.value, DomainError)


def test_single_line_text_turns_newlines_into_spaces() -> None:
    assert clean_text("Kira\nRoad\tEast", field="address", high=50) == "Kira Road East"


def test_free_text_keeps_line_breaks_and_the_emoji_joiner() -> None:
    body = "Hello\r\n\r\n\r\n  second line  \nthird‍"
    assert clean_text(body, field="message", high=100, multiline=True) == (
        "Hello\n\nsecond line\nthird‍"
    )


def test_free_text_still_rejects_nul() -> None:
    with pytest.raises(InvalidText):
        clean_text("hi\x00", field="message", high=100, multiline=True)


def test_length_is_checked_after_cleaning() -> None:
    assert clean_text("  ab  ", field="x", low=2, high=2) == "ab"
    with pytest.raises(InvalidText, match="x must be 2 to 5 characters"):
        clean_text(" a ", field="x", low=2, high=5)
    with pytest.raises(InvalidText):
        clean_text("abcdef", field="x", low=2, high=5)


def test_non_strings_are_rejected() -> None:
    with pytest.raises(InvalidText):
        clean_text(None, field="x", high=5)  # type: ignore[arg-type]


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("  Nakato   Sarah ", "Nakato Sarah"),
        ("O'Brien Okello", "O'Brien Okello"),
        ("Mary-Jane K. Atim", "Mary-Jane K. Atim"),
        ("Zoë Nantongo", "Zoë Nantongo"),
        ("Ss\u2019ewanyana", "Ss\u2019ewanyana"),
    ],
)
def test_person_names_allow_letters_and_name_punctuation(raw: str, expected: str) -> None:
    assert clean_person_name(raw, field="full_name") == expected


@pytest.mark.parametrize("bad", ["Sarah 2", "<script>", "Sarah@home", "a", "Nakato_Sarah", "--"])
def test_person_names_reject_other_characters(bad: str) -> None:
    with pytest.raises(InvalidText) as caught:
        clean_person_name(bad, field="full_name")
    assert caught.value.field == "full_name"
