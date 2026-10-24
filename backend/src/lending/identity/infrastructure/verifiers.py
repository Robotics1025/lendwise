"""`IdentityVerifier` adapters. Manual officer review is the first one (ADR 0006); a provider
adapter (Smile ID or NIRA) can later decide or pre-check without changing the API."""

from __future__ import annotations

from lending.identity.application.ports import Assessment, SubmittedIdentity


class ManualReviewVerifier:
    """Leaves every submission pending; a loan officer or credit manager decides it."""

    def assess(self, identity: SubmittedIdentity) -> Assessment | None:
        return None
