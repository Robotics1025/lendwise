"""`IdentityVerifier` adapters. Manual officer review is the first one (ADR 0006); a provider
adapter (Smile ID or NIRA) can later decide or pre-check without changing the API."""

from __future__ import annotations

from lending.identity.application.ports import Assessment, IdentityVerifier, SubmittedIdentity
from lending.identity.domain.verification import ReviewOutcome


class ManualReviewVerifier:
    """Leaves every submission pending; a loan officer or credit manager decides it."""

    def assess(self, identity: SubmittedIdentity) -> Assessment | None:
        return None


class AllowlistVerifier:
    """Verifies the sign-in numbers on a short list at once, for testing while the registry
    provider is down; every other submission goes to [fallback] (staff review or the registry).

    Set by `KYC_TEST_AUTO_APPROVE` (comma-separated +256… numbers). Use only Firebase test
    numbers or the team's own phones, and clear it before launch.
    """

    def __init__(self, numbers: frozenset[str], fallback: IdentityVerifier) -> None:
        self._numbers = numbers
        self._fallback = fallback

    def lists(self, login_phone: str | None) -> bool:
        """Whether this sign-in number is on the test list."""
        return login_phone is not None and login_phone in self._numbers

    def assess(self, identity: SubmittedIdentity) -> Assessment | None:
        if self.lists(identity.login_phone):
            return Assessment(
                ReviewOutcome.VERIFY,
                "ID_OK",
                "Test number: verified automatically (KYC_TEST_AUTO_APPROVE)",
                "test-numbers",
            )
        return self._fallback.assess(identity)
