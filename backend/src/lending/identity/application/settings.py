"""Identity configuration, composed in `lending.main` from the environment and config files."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import tzinfo
from zoneinfo import ZoneInfo

from lending.identity.domain.account import CONSENT_KINDS


@dataclass(frozen=True, slots=True)
class IdentitySettings:
    borrower_portal_url: str  # verification links point here: {url}/verify-email?token=...
    notice_versions: Mapping[str, str]  # consent kind -> version of the notice the person saw
    verification_emails_per_hour: int = 3
    # Upper-case district names a profile may name (config/uganda_districts.json, ADR 0022).
    # Empty only in tests that do not care; `lending.main` always loads the list.
    districts: frozenset[str] = frozenset()

    def __post_init__(self) -> None:
        missing = [kind for kind in CONSENT_KINDS if kind not in self.notice_versions]
        if missing:
            raise ValueError(f"consent notice versions missing for {missing}")
        object.__setattr__(self, "borrower_portal_url", self.borrower_portal_url.rstrip("/"))


@dataclass(frozen=True, slots=True)
class KycSettings:
    """Identity verification configuration (`KYC_REQUIRE_SELFIE`, ADR 0006)."""

    require_selfie: bool = False
    # Ages are counted on the calendar date in Uganda.
    timezone: tzinfo = field(default_factory=lambda: ZoneInfo("Africa/Kampala"))


@dataclass(frozen=True, slots=True)
class StaffSettings:
    """Staff administration configuration (`ADMIN_PORTAL_URL`)."""

    admin_portal_url: str  # invite links point here: {url}/set-password?token=...

    def __post_init__(self) -> None:
        object.__setattr__(self, "admin_portal_url", self.admin_portal_url.rstrip("/"))
