"""Credit bureau checks on loan applications (ADR 0030): run after submission, kept per
application, read and re-run only by staff, and never break anything when the bureau fails."""

from __future__ import annotations

from datetime import timedelta
from decimal import Decimal
from typing import TYPE_CHECKING
from uuid import UUID

import pytest
from fastapi.testclient import TestClient

from lending.main import create_app
from lending.origination.application.credit_checks import (
    BureauReport,
    CreditBureauUnavailable,
    CreditCheckService,
)
from lending.origination.application.service import OriginationService
from lending.origination.domain.credit_check import BureauScore, CheckStatus, CreditCheck
from lending.origination.domain.loan_application import ProductTerms
from lending.origination.infrastructure.credit_check_store import (
    InMemoryCreditCheckStore,
    PostgresCreditCheckStore,
)
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
)
from lending.shared.application.errors import NotFound, PermissionDenied
from lending.shared.application.security import Actor
from lending.shared.domain.model import DomainError
from lending.shared.presentation.auth import DevHeaderAuthenticator
from tests.support import FixedClock, make_origination_service

from .test_http_api import BASE, BORROWER, OFFICER, submit_body, with_key
from .test_origination_service import submit_cmd

if TYPE_CHECKING:
    from sqlalchemy import Engine

    from lending.origination.infrastructure.postgres import PostgresOriginationStore

CRB = BureauScore("CRB", Decimal(722), "AAA", "Excellent", Decimal("6.25"), "2026-11")


class FakeBureau:
    name = "fake"

    def __init__(self, *answers: BureauReport | Exception) -> None:
        self.answers = list(answers)
        self.asked: list[tuple[str, str | None]] = []

    def score(self, *, nin: str, phone: str | None) -> BureauReport:
        self.asked.append((nin, phone))
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer


def checks(
    store: InMemoryOriginationStore, clock: FixedClock, bureau: FakeBureau | None
) -> CreditCheckService:
    return CreditCheckService(
        uow_factory=store.unit_of_work, bureau=bureau, store=InMemoryCreditCheckStore(), clock=clock
    )


def test_a_score_is_kept_for_the_application(
    service: OriginationService,
    store: InMemoryOriginationStore,
    clock: FixedClock,
    borrower: Actor,
    officer: Actor,
) -> None:
    view = service.submit(borrower, submit_cmd())
    bureau = FakeBureau(BureauReport("REF-1", (CRB,), open_loans=1, worst_days_in_arrears=0))
    svc = checks(store, clock, bureau)
    svc.run(UUID(view.id))
    nin, phone = bureau.asked[0]
    assert nin and phone  # the applicant's NIN and payout number
    check = svc.get(officer, view.id)
    assert check is not None and check.status is CheckStatus.SCORED
    assert check.scores[0].score == Decimal(722) and check.reference == "REF-1"


def test_no_file_and_unavailable_are_answers_not_errors(
    service: OriginationService,
    store: InMemoryOriginationStore,
    clock: FixedClock,
    borrower: Actor,
    officer: Actor,
) -> None:
    view = service.submit(borrower, submit_cmd())
    nobody = BureauScore("CRB", None, no_file=True, note="USER WITH IDENTIFIER NOT FOUND")
    svc = checks(
        store, clock, FakeBureau(BureauReport("R", (nobody,)), CreditBureauUnavailable("down"))
    )
    svc.run(UUID(view.id))
    assert svc.get(officer, view.id).status is CheckStatus.NO_FILE  # type: ignore[union-attr]
    svc.run(UUID(view.id))
    latest = svc.get(officer, view.id)
    assert latest is not None and latest.status is CheckStatus.UNAVAILABLE and latest.note == "down"


def test_a_bureau_crash_never_escapes_the_background_task(
    service: OriginationService, store: InMemoryOriginationStore, clock: FixedClock, borrower: Actor
) -> None:
    view = service.submit(borrower, submit_cmd())
    checks(store, clock, FakeBureau(RuntimeError("boom"))).run_safely(UUID(view.id))


def test_scheduled_run_checks_open_applications_once_and_retries_unanswered_hourly(
    service: OriginationService, store: InMemoryOriginationStore, clock: FixedClock, borrower: Actor
) -> None:
    service.submit(borrower, submit_cmd())
    bureau = FakeBureau(CreditBureauUnavailable("down"), BureauReport("R", (CRB,)))
    svc = checks(store, clock, bureau)
    assert svc.run_due() == 1
    assert svc.run_due() == 0  # unanswered less than an hour ago
    clock.current += timedelta(hours=1, minutes=1)
    assert svc.run_due() == 1
    assert svc.run_due() == 0  # scored now


def test_only_staff_read_and_only_deciders_rerun(
    service: OriginationService,
    store: InMemoryOriginationStore,
    clock: FixedClock,
    borrower: Actor,
    officer: Actor,
    auditor: Actor,
) -> None:
    view = service.submit(borrower, submit_cmd())
    svc = checks(store, clock, FakeBureau(BureauReport("R", (CRB,))))
    with pytest.raises(PermissionDenied):
        svc.get(borrower, view.id)
    assert svc.get(auditor, view.id) is None
    with pytest.raises(PermissionDenied):
        svc.recheck(auditor, view.id)
    assert svc.recheck(officer, view.id) is not None
    with pytest.raises(NotFound):
        svc.recheck(officer, "00000000-0000-0000-0000-000000000000")


def test_without_a_bureau_nothing_is_asked(
    service: OriginationService, store: InMemoryOriginationStore, clock: FixedClock, borrower: Actor
) -> None:
    view = service.submit(borrower, submit_cmd())
    svc = checks(store, clock, None)
    assert not svc.enabled and svc.run(UUID(view.id)) is None and svc.run_due() == 0


def test_a_scored_check_needs_a_score(clock: FixedClock) -> None:
    with pytest.raises(DomainError):
        CreditCheck(UUID(int=1), clock.now(), CheckStatus.SCORED, "fake")


def test_http_submission_checks_in_the_background_and_staff_read_it(
    store: InMemoryOriginationStore, clock: FixedClock, personal_loan_v1: ProductTerms
) -> None:
    service = make_origination_service(
        uow_factory=store.unit_of_work,
        catalog=InMemoryProductCatalog([personal_loan_v1]),
        clock=clock,
    )
    app = create_app(origination_service=service, authenticator=DevHeaderAuthenticator())
    bureau = FakeBureau(BureauReport("REF-9", (CRB,)), CreditBureauUnavailable("down"))
    app.state.credit_check_service = checks(store, clock, bureau)
    with TestClient(app) as client:
        created = client.post(
            BASE, json=submit_body(), headers=with_key(BORROWER, "submit-key-0001")
        )
        assert created.status_code == 201
        app_id = created.json()["id"]
        url = f"{BASE}/{app_id}/credit-check"
        seen = client.get(url, headers=OFFICER).json()
        assert seen["enabled"] is True and seen["check"]["status"] == "scored"
        assert seen["check"]["scores"][0] == {
            "source": "CRB",
            "score": "722",
            "band": "AAA",
            "rating": "Excellent",
            "default_probability_percent": "6.25",
            "period": "2026-11",
            "no_file": False,
            "note": None,
        }
        assert client.get(url, headers=BORROWER).status_code == 403
        again = client.post(url, headers=OFFICER).json()
        assert again["check"]["status"] == "unavailable"


@pytest.mark.postgres
def test_postgres_keeps_the_newest_check_per_application(
    pg_store: PostgresOriginationStore,
    clock: FixedClock,
    catalog: InMemoryProductCatalog,
    borrower: Actor,
    engine: Engine,
) -> None:
    service = make_origination_service(
        uow_factory=pg_store.unit_of_work, catalog=catalog, clock=clock
    )
    view = service.submit(borrower, submit_cmd())
    key = UUID(view.id)
    checks_store = PostgresCreditCheckStore(engine)
    checks_store.save(
        CreditCheck.unavailable(
            application_id=key, checked_at=clock.now(), provider="fake", note="down"
        )
    )
    later = clock.now() + timedelta(minutes=5)
    nobody = BureauScore("MNO", None, no_file=True, note="none")
    checks_store.save(
        CreditCheck.from_scores(
            application_id=key,
            checked_at=later,
            provider="fake",
            reference="R",
            scores=(CRB, nobody),
        )
    )
    latest = checks_store.latest(key)
    assert latest is not None and latest.status is CheckStatus.SCORED and latest.checked_at == later
    assert latest.scores == (CRB, nobody)
    assert checks_store.latest_for([key, UUID(int=9)]) == {key: latest}
