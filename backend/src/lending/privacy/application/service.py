"""Use cases for data-rights requests (ADR 0013, DPPA 2019).

A borrower asks for access, correction, deletion or to withdraw consent; staff (admin or
operations) record the outcome with a note the borrower reads. Auditors read the queue. Every
change and its audit entry commit together. The work itself (exporting, correcting or deleting
data in other contexts) is done by staff outside this service for now; this records the request,
the deadline and the answer.
"""

from __future__ import annotations

from collections.abc import Callable
from uuid import UUID, uuid4

from lending.privacy.application.errors import OpenRequestExists
from lending.privacy.application.ports import AuditEntry, UnitOfWork
from lending.privacy.application.views import DataRequestView, StaffDataRequestView
from lending.privacy.domain.data_request import (
    DataRequest,
    DataRequestDecided,
    DataRequestReceived,
    Outcome,
    RequestKind,
    RequestStatus,
)
from lending.shared.application.errors import (
    Conflict,
    IdempotencyConflict,
    InvalidRequest,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.ports import Clock, IdempotencyRecord, fingerprint
from lending.shared.application.security import Actor, Role, require_role

READERS = (Role.ADMIN, Role.OPERATIONS, Role.AUDITOR)
DECIDERS = (Role.ADMIN, Role.OPERATIONS)


def _require_any(actor: Actor, roles: tuple[Role, ...]) -> None:
    if not any(actor.has(role) for role in roles):
        raise PermissionDenied(f"requires one of the roles {[r.value for r in roles]}")


def _kind(value: str) -> RequestKind:
    try:
        return RequestKind(value)
    except ValueError:
        raise InvalidRequest(f"unknown request kind {value!r}") from None


def _audit(request: DataRequest, actor: Actor) -> list[AuditEntry]:
    entries = []
    for event in request.pull_events():
        if isinstance(event, DataRequestReceived):
            action, detail = "data_request.received", {"kind": event.kind.value}
        elif isinstance(event, DataRequestDecided):
            action = f"data_request.{event.outcome.value}"
            detail = {"kind": request.kind.value, "outcome": event.outcome.value}
        else:  # pragma: no cover - every event of the aggregate is handled above
            continue
        entries.append(
            AuditEntry(event.occurred_at, actor.id, action, request.id, request.borrower_id, detail)
        )
    return entries


class DataRightsService:
    def __init__(self, *, uow_factory: Callable[[], UnitOfWork], clock: Clock) -> None:
        self._uow_factory = uow_factory
        self._clock = clock

    # --- Borrower ------------------------------------------------------------------------

    def submit(
        self, actor: Actor, kind: str, details: str | None, idempotency_key: str | None
    ) -> DataRequestView:
        require_role(actor, Role.BORROWER)
        request_kind = _kind(kind)
        scope = f"privacy.data_request:{actor.id}"
        print_ = fingerprint({"kind": request_kind.value, "details": details})
        try:
            with self._uow_factory() as uow:
                if idempotency_key:
                    replay = self._replay(uow, scope, idempotency_key, print_)
                    if replay is not None:
                        return replay
                self._refuse_if_open(uow, actor.id, request_kind)
                request = DataRequest.receive(
                    uuid4(), actor.id, request_kind, details, self._clock.now()
                )
                view = DataRequestView.of(request)
                uow.data_requests.add(request)
                for entry in _audit(request, actor):
                    uow.audit.append(entry)
                if idempotency_key:
                    uow.idempotency.put(
                        scope,
                        idempotency_key,
                        IdempotencyRecord(print_, str(request.id), view.to_json()),
                    )
                uow.commit()
                return view
        except IdempotencyConflict:
            raise
        except Conflict:
            # A concurrent submit won: replay it, or name the open request it created.
            with self._uow_factory() as uow:
                if idempotency_key:
                    replay = self._replay(uow, scope, idempotency_key, print_)
                    if replay is not None:
                        return replay
                self._refuse_if_open(uow, actor.id, request_kind)
            raise

    def my_requests(self, actor: Actor) -> list[DataRequestView]:
        require_role(actor, Role.BORROWER)
        with self._uow_factory() as uow:
            return [DataRequestView.of(r) for r in uow.data_requests.for_borrower(actor.id)]

    # --- Staff ---------------------------------------------------------------------------

    def list_requests(
        self, actor: Actor, status: str | None, limit: int = 100
    ) -> list[StaffDataRequestView]:
        _require_any(actor, READERS)
        try:
            wanted = None if status is None else RequestStatus(status)
        except ValueError:
            raise InvalidRequest(f"unknown status {status!r}") from None
        now = self._clock.now()
        with self._uow_factory() as uow:
            found = uow.data_requests.list(wanted, max(1, min(limit, 200)))
        return [StaffDataRequestView.of(r, now) for r in found]

    def decide(
        self, actor: Actor, request_id: str, outcome: str, note: str, idempotency_key: str
    ) -> StaffDataRequestView:
        """Complete or refuse a request. A retry with the same key returns the first answer."""
        _require_any(actor, DECIDERS)
        if not idempotency_key:
            raise InvalidRequest("Idempotency-Key header is required")
        try:
            decision = Outcome(outcome)
        except ValueError:
            raise InvalidRequest(f"unknown outcome {outcome!r}") from None
        scope = f"privacy.decide:{actor.id}"
        print_ = fingerprint({"request_id": request_id, "outcome": decision.value, "note": note})
        now = self._clock.now()
        try:
            with self._uow_factory() as uow:
                stored = self._decision_replay(uow, scope, idempotency_key, print_)
                if stored is not None:
                    return stored
                request = self._load(uow, request_id)
                request.decide(decision, note, actor.id, now)
                uow.data_requests.update(request)
                for entry in _audit(request, actor):
                    uow.audit.append(entry)
                view = StaffDataRequestView.of(request, now)
                record = IdempotencyRecord(print_, str(request.id), view.to_json())
                uow.idempotency.put(scope, idempotency_key, record)
                uow.commit()
                return view
        except IdempotencyConflict:
            raise
        except Conflict:
            with self._uow_factory() as uow:
                stored = self._decision_replay(uow, scope, idempotency_key, print_)
            if stored is not None:
                return stored
            raise

    @staticmethod
    def _decision_replay(
        uow: UnitOfWork, scope: str, key: str, print_: str
    ) -> StaffDataRequestView | None:
        record = uow.idempotency.get(scope, key)
        if record is None:
            return None
        if record.fingerprint != print_:
            raise IdempotencyConflict("idempotency key was already used for a different request")
        return StaffDataRequestView.from_json(record.response)

    # --- Helpers -------------------------------------------------------------------------

    @staticmethod
    def _refuse_if_open(uow: UnitOfWork, borrower_id: str, kind: RequestKind) -> None:
        for existing in uow.data_requests.for_borrower(borrower_id):
            if existing.kind is kind and existing.is_open:
                raise OpenRequestExists(str(existing.id))

    @staticmethod
    def _load(uow: UnitOfWork, request_id: str) -> DataRequest:
        try:
            key = UUID(request_id)
        except ValueError:
            raise NotFound(f"data request {request_id} not found") from None
        request = uow.data_requests.get(key)
        if request is None:
            raise NotFound(f"data request {request_id} not found")
        return request

    @staticmethod
    def _replay(uow: UnitOfWork, scope: str, key: str, print_: str) -> DataRequestView | None:
        record = uow.idempotency.get(scope, key)
        if record is None:
            return None
        if record.fingerprint != print_:
            raise IdempotencyConflict("idempotency key was already used for a different request")
        return DataRequestView.from_json(record.response)
