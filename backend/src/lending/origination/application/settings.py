"""Origination configuration, loaded from `backend/config/origination.json` by `lending.main`.

Values are working defaults agreed in the design spec (§11a.8, §13), not code constants: changing
one is a configuration change that needs owner sign-off.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import time, tzinfo
from typing import Any
from zoneinfo import ZoneInfo

from lending.origination.domain.sla import BusinessCalendar


@dataclass(frozen=True, slots=True)
class OriginationSettings:
    calendar: BusinessCalendar
    sla_business_hours: int
    offer_validity_days: int

    @property
    def timezone(self) -> tzinfo:
        return self.calendar.timezone

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> OriginationSettings:
        hours, days = data["sla_business_hours"], data["offer_validity_days"]
        if not (isinstance(hours, int) and hours > 0 and isinstance(days, int) and days > 0):
            raise ValueError("sla_business_hours and offer_validity_days must be positive integers")
        return cls(
            calendar=BusinessCalendar(
                timezone=ZoneInfo(str(data["timezone"])),
                day_start=time.fromisoformat(str(data["business_day_start"])),
                day_end=time.fromisoformat(str(data["business_day_end"])),
            ),
            sla_business_hours=hours,
            offer_validity_days=days,
        )
