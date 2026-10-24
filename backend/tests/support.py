from __future__ import annotations

import json
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from lending.origination.application.ports import ProductCatalog, UnitOfWork
from lending.origination.application.service import OriginationService
from lending.origination.application.settings import OriginationSettings

SUBMITTED_AT = datetime(2026, 10, 1, 9, 0, tzinfo=UTC)
CONFIG_DIR = Path(__file__).resolve().parents[1] / "config"


class FixedClock:
    def __init__(self, now: datetime = SUBMITTED_AT) -> None:
        self.current = now

    def now(self) -> datetime:
        return self.current


def load_config(name: str) -> Any:
    return json.loads((CONFIG_DIR / name).read_text(encoding="utf-8"))


def origination_settings() -> OriginationSettings:
    """The working defaults from backend/config/origination.json."""
    return OriginationSettings.from_dict(load_config("origination.json"))


def make_origination_service(
    *,
    uow_factory: Callable[[], UnitOfWork],
    catalog: ProductCatalog,
    clock: FixedClock,
    **overrides: Any,
) -> OriginationService:
    kwargs: dict[str, Any] = {"settings": origination_settings()}
    kwargs.update(overrides)
    return OriginationService(uow_factory=uow_factory, catalog=catalog, clock=clock, **kwargs)
