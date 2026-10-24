"""Identity configuration, composed in `lending.main` from the environment and config files."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass

from lending.identity.domain.account import CONSENT_KINDS


@dataclass(frozen=True, slots=True)
class IdentitySettings:
    borrower_portal_url: str  # verification links point here: {url}/verify-email?token=...
    notice_versions: Mapping[str, str]  # consent kind -> version of the notice the person saw
    verification_emails_per_hour: int = 3

    def __post_init__(self) -> None:
        missing = [kind for kind in CONSENT_KINDS if kind not in self.notice_versions]
        if missing:
            raise ValueError(f"consent notice versions missing for {missing}")
        object.__setattr__(self, "borrower_portal_url", self.borrower_portal_url.rstrip("/"))
