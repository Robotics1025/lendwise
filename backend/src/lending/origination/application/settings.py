"""Origination configuration, loaded from `backend/config/origination.json` by `lending.main`.

Values are working defaults agreed in the design spec, not code constants: changing one is a
configuration change that needs owner sign-off.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import tzinfo
from typing import Any
from zoneinfo import ZoneInfo


@dataclass(frozen=True, slots=True)
class OriginationSettings:
    timezone: tzinfo

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> OriginationSettings:
        return cls(timezone=ZoneInfo(str(data["timezone"])))
