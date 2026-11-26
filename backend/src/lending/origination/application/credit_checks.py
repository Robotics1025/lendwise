"""Credit bureau checks for loan applications (ADR 0030).

Runs right after an application is saved (in the background, so the applicant never waits), on
the scheduled jobs for any open application still without a check, and when staff ask again.
A bureau failure never touches the application: it is recorded as `unavailable` and retried.
The result informs staff; it does not approve or reject anything.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass
from typing import Protocol
from uuid import UUID

from lending.origination.application.ports import UnitOfWork
from lending.origination.application.queries import ApplicationFilter
from lending.origination.domain.credit_check import BureauScore, CreditCheck
from lending.shared.application.errors import NotFound, PermissionDenied
from lending.shared.application.ports import Clock
from lending.shared.application.security import Actor, Role

log = logging.getLogger(__name__)

READERS = (Role.LOAN_OFFICER, Role.CREDIT_MANAGER, Role.AUDITOR)
CHECKERS = (Role.LOAN_OFFICER, Role.CREDIT_MANAGER)


@dataclass(frozen=True, slots=True)
class BureauReport:
    reference: str | None
    scores: tuple[BureauScore, ...]
    open_loans: int | None = None
    worst_days_in_arrears: int | None = None


class CreditBureauUnavailable(Exception):
    """The bureau gave no usable answer; record it and try again later."""


class CreditBureau(Protocol):
    """A credit reference bureau (GnuGrid CRB), asked about an individual by NIN and phone."""

    @property
    def name(self) -> str: ...

    def score(self, *, nin: str, phone: str | None) -> BureauReport:
        """Raises `CreditBureauUnavailable` when there is no usable answer."""
        ...


class CreditCheckStore(Protocol):
    def save(self, check: CreditCheck) -> None:
        """Keep the check; the newest per application is the one shown."""
        ...

    def latest(self, application_id: UUID) -> CreditCheck | None: ...

    def latest_for(self, application_ids: list[UUID]) -> dict[UUID, CreditCheck]: ...


class CreditCheckService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        bureau: CreditBureau | None,
        store: CreditCheckStore,
        clock: Clock,
    ) -> None:
        self._uow_factory = uow_factory
        self._bureau = bureau
        self._store = store
        self._clock = clock

    @property
    def enabled(self) -> bool:
        return self._bureau is not None

    def run(self, application_id: UUID) -> CreditCheck | None:
        """Ask the bureau about one application's applicant and keep the answer."""
        bureau = self._bureau
        if bureau is None:
            return None
        with self._uow_factory() as uow:
            application = uow.applications.get(application_id)
        if application is None or application.applicant is None:
            return None
        applicant = application.applicant
        now = self._clock.now()
        try:
            report = bureau.score(nin=applicant.nin, phone=applicant.mobile_money_number)
        except CreditBureauUnavailable as error:
            log.warning("credit check for %s gave no answer: %s", application_id, error)
            check = CreditCheck.unavailable(
                application_id=application_id, checked_at=now, provider=bureau.name, note=str(error)
            )
        else:
            check = CreditCheck.from_scores(
                application_id=application_id,
                checked_at=now,
                provider=bureau.name,
                reference=report.reference,
                scores=report.scores,
                open_loans=report.open_loans,
                worst_days_in_arrears=report.worst_days_in_arrears,
            )
        self._store.save(check)
        return check

    def run_safely(self, application_id: UUID) -> None:
        """For the background task after submission: never raises."""
        try:
            self.run(application_id)
        except Exception:
            log.exception("credit check for %s failed", application_id)

    def run_due(self, limit: int = 20) -> int:
        """Open applications with no check yet, or whose last check found no bureau answer."""
        if self._bureau is None:
            return 0
        with self._uow_factory() as uow:
            items, _ = uow.queries.list(
                ApplicationFilter(statuses=("submitted", "in_review")), None, 100
            )
        ids = [a.id for a in items]
        latest = self._store.latest_for(ids)
        due = [i for i in ids if i not in latest or latest[i].status.value == "unavailable"]
        done = 0
        for application_id in due[:limit]:
            last = latest.get(application_id)
            # Retry an unanswered check at most once an hour.
            if last is not None and (self._clock.now() - last.checked_at).total_seconds() < 3600:
                continue
            self.run_safely(application_id)
            done += 1
        return done

    def get(self, actor: Actor, application_id: str) -> CreditCheck | None:
        if not any(actor.has(r) for r in READERS):
            raise PermissionDenied("not allowed to view credit checks")
        return self._store.latest(_key(application_id))

    def recheck(self, actor: Actor, application_id: str) -> CreditCheck | None:
        if not any(actor.has(r) for r in CHECKERS):
            raise PermissionDenied("not allowed to run credit checks")
        key = _key(application_id)
        with self._uow_factory() as uow:
            if uow.applications.get(key) is None:
                raise NotFound(f"application {application_id} not found")
        return self.run(key)


def _key(application_id: str) -> UUID:
    try:
        return UUID(application_id)
    except ValueError:
        raise NotFound(f"application {application_id} not found") from None
