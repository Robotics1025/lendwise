"""RegistryVerifier: asks a national ID registry and turns the answer into an Assessment."""

from __future__ import annotations

from datetime import date
from uuid import uuid4

from lending.identity.application.ports import RegistryQuery, RegistryUnavailable, SubmittedIdentity
from lending.identity.application.registry_verifier import RegistryVerifier
from lending.identity.domain.registry_review import RegistryAnswer, ReviewMode
from lending.identity.domain.verification import ReviewOutcome

IDENTITY = SubmittedIdentity(
    account_id=uuid4(),
    full_name="Amina Nakato",
    nin="CF90012345678A",
    card_number="012345678",
    date_of_birth=date(1990, 5, 17),
)


class Registry:
    def __init__(self, answer: RegistryAnswer | None) -> None:
        self.answer = answer
        self.asked: list[RegistryQuery] = []

    def check(self, query: RegistryQuery) -> RegistryAnswer:
        self.asked.append(query)
        if self.answer is None:
            raise RegistryUnavailable("down")
        return self.answer


def test_a_confirmed_identity_is_verified_and_says_who_decided() -> None:
    registry = Registry(RegistryAnswer(True, True, True, reference="req-1"))
    assessment = RegistryVerifier(registry, ReviewMode.VERIFY_ONLY, name="fake").assess(IDENTITY)
    assert assessment is not None
    assert (assessment.outcome, assessment.reason_code) == (ReviewOutcome.VERIFY, "ID_OK")
    assert assessment.verifier == "registry:fake" and "req-1" in assessment.note
    [query] = registry.asked
    assert (query.nin, query.card_number, query.full_name) == (
        "CF90012345678A",
        "012345678",
        "Amina Nakato",
    )


def test_a_mismatch_is_rejected_only_when_allowed() -> None:
    registry = Registry(RegistryAnswer(False, True, True))
    assert RegistryVerifier(registry, ReviewMode.VERIFY_ONLY, name="fake").assess(IDENTITY) is None
    rejected = RegistryVerifier(registry, ReviewMode.VERIFY_AND_REJECT, name="fake").assess(
        IDENTITY
    )
    assert rejected is not None and rejected.reason_code == "ID_DETAILS_MISMATCH"
    assert rejected.outcome is ReviewOutcome.REJECT


def test_an_unavailable_registry_leaves_it_for_staff() -> None:
    assert (
        RegistryVerifier(Registry(None), ReviewMode.VERIFY_ONLY, name="x").assess(IDENTITY) is None
    )


def test_off_never_asks_the_registry() -> None:
    registry = Registry(RegistryAnswer(True, True, True))
    assert RegistryVerifier(registry, ReviewMode.OFF, name="x").assess(IDENTITY) is None
    assert registry.asked == []
