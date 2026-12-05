"""A fake national ID registry for development and tests. It contacts nobody.

The last three digits of the NIN choose the answer, so testers can try every path from the app:

    ...000X  NIN, card number and date of birth do not belong together
    ...111X  the name does not match
    ...222X  the card is expired or not valid
    ...333X  the registry is down (staff decide)
    ...444X  the registry cannot tell (staff decide)
    anything else: everything matches

Production refuses to start with it (see `lending.main`).
"""

from __future__ import annotations

from itertools import count

from lending.identity.application.ports import RegistryQuery, RegistryUnavailable
from lending.identity.domain.registry_review import RegistryAnswer

SCENARIOS: dict[str, RegistryAnswer] = {
    "000": RegistryAnswer(details_match=False, name_match=True, card_valid=True),
    "111": RegistryAnswer(details_match=True, name_match=False, card_valid=True),
    "222": RegistryAnswer(details_match=True, name_match=True, card_valid=False),
    "444": RegistryAnswer(details_match=None, name_match=None, card_valid=None),
}
MATCH = RegistryAnswer(details_match=True, name_match=True, card_valid=True)


class FakeNationalIdRegistry:
    def __init__(self) -> None:
        self._ids = count(1)

    def check(self, query: RegistryQuery) -> RegistryAnswer:
        digits = query.nin[2:-1]
        if digits.endswith("333"):
            raise RegistryUnavailable("fake registry outage")
        answer = SCENARIOS.get(digits[-3:], MATCH)
        return RegistryAnswer(
            answer.details_match,
            answer.name_match,
            answer.card_valid,
            reference=f"fake-{next(self._ids)}",
        )
