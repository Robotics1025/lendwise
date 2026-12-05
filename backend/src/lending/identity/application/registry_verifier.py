"""An `IdentityVerifier` that asks the national ID registry (ADR 0011).

Single job: put the registry's answer through the review rule. The registry is a port, so a fake
runs in development and tests, and ioTec Verify (or another provider) runs once its keys are set,
without this class changing.
"""

from __future__ import annotations

import logging

from lending.identity.application.ports import (
    Assessment,
    NationalIdRegistry,
    RegistryQuery,
    RegistryUnavailable,
    SubmittedIdentity,
)
from lending.identity.domain.registry_review import ReviewMode, automatic_decision
from lending.identity.domain.verification import ReviewOutcome

log = logging.getLogger(__name__)


class RegistryVerifier:
    def __init__(self, registry: NationalIdRegistry, mode: ReviewMode, *, name: str) -> None:
        self._registry = registry
        self._mode = mode
        self._name = name

    def assess(self, identity: SubmittedIdentity) -> Assessment | None:
        if self._mode is ReviewMode.OFF:
            return None
        try:
            answer = self._registry.check(
                RegistryQuery(
                    reference=str(identity.account_id),
                    nin=identity.nin,
                    card_number=identity.card_number,
                    date_of_birth=identity.date_of_birth,
                    full_name=identity.full_name,
                )
            )
        except RegistryUnavailable as error:
            log.warning("registry check for %s gave no answer: %s", identity.account_id, error)
            return None
        decision = automatic_decision(answer, self._mode)
        if decision is None:
            return None
        outcome, code = decision
        note = f"Automatic registry check ({self._name})"
        if answer.reference:
            note += f", request {answer.reference}"
        return Assessment(ReviewOutcome(outcome), code, note, f"registry:{self._name}")
