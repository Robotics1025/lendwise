"""Offer expiry job: approved offers past their expiry become `offer_expired` (Task B7).

Each application expires in its own unit of work, so the status change and its `OfferExpired`
outbox entry commit together. An offer accepted (or expired by another run) between the scan and
the write is skipped: the optimistic version check or the domain state check stops it. Running
the job again finds nothing to do.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime

from lending.origination.application.ports import UnitOfWork
from lending.shared.application.errors import Conflict
from lending.shared.domain.model import StateConflict


class OfferExpiryJob:
    def __init__(self, *, uow_factory: Callable[[], UnitOfWork]) -> None:
        self._uow_factory = uow_factory

    def expire_due_offers(self, now: datetime) -> int:
        """Expire every offer due at `now`; returns how many were expired by this run."""
        with self._uow_factory() as uow:
            due = uow.queries.offers_due(now)
        expired = 0
        for application_id in due:
            try:
                with self._uow_factory() as uow:
                    application = uow.applications.get(application_id)
                    if application is None:
                        continue
                    application.expire_offer(now)
                    uow.applications.update(application)
                    uow.outbox.append(application.pull_events())
                    uow.commit()
                    expired += 1
            except (Conflict, StateConflict):
                continue
        return expired
