"""Uganda mobile money numbers and the networks LendWise pays and collects through.

Shared because identity (the numbers a borrower keeps) and servicing (where a collection goes,
and what a provider adapter sends) apply the same rule.
"""

from __future__ import annotations

import re
from enum import StrEnum

from lending.shared.domain.model import DomainError


class MobileNetwork(StrEnum):
    MTN = "MTN"
    AIRTEL = "AIRTEL"


# Prefixes after +256. Other prefixes are not mobile money numbers our providers serve.
AIRTEL_PREFIXES = ("70", "74", "75")
MTN_PREFIXES = ("76", "77", "78", "79", "39")
UNSUPPORTED_NETWORK = "only MTN and Airtel mobile money numbers are supported"
_INTERNATIONAL = re.compile(r"\+256[0-9]{9}")


class UnsupportedNumber(DomainError):
    """Not a Uganda MTN or Airtel mobile money number."""


def network_for(msisdn: str) -> MobileNetwork | None:
    """The network of a number written as +256XXXXXXXXX or 256XXXXXXXXX; None for any other."""
    digits = msisdn.removeprefix("+")
    if not (digits.startswith("256") and len(digits) == 12 and digits.isdigit()):
        return None
    prefix = digits[3:5]
    if prefix in AIRTEL_PREFIXES:
        return MobileNetwork.AIRTEL
    if prefix in MTN_PREFIXES:
        return MobileNetwork.MTN
    return None


def normalise_mobile_money_number(raw: str) -> str:
    """A number typed as 07XXXXXXXX, 256XXXXXXXXX or +256XXXXXXXXX, as +256XXXXXXXXX.

    Raises `UnsupportedNumber` unless it is an MTN or Airtel Uganda number.
    """
    number = re.sub(r"[\s-]", "", raw) if isinstance(raw, str) else ""
    if number.startswith("0") and len(number) == 10:
        number = f"+256{number[1:]}"
    elif number.startswith("256"):
        number = f"+{number}"
    if not _INTERNATIONAL.fullmatch(number):
        raise UnsupportedNumber("enter a Uganda mobile money number like 0772123456")
    if network_for(number) is None:
        raise UnsupportedNumber(UNSUPPORTED_NETWORK)
    return number
