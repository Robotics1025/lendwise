"""Offer expiry job and demo seed (plan Task B7). Runs in memory and on PostgreSQL."""

from __future__ import annotations

from collections.abc import Callable
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from lending.main import cli, create_dev_app
from lending.origination.application.expire_offers import OfferExpiryJob
from lending.origination.application.ports import UnitOfWork
from lending.origination.application.service import OriginationService
from lending.shared.application.security import Actor
from tests.support import FixedClock

from .test_http_api import OFFICER
from .test_lifecycle_service import approved


def events(uow_factory: Callable[[], UnitOfWork], application_id: str) -> list[str]:
    from uuid import UUID

    with uow_factory() as uow:
        return [e.event_type for e in uow.queries.events(UUID(application_id))]


def test_expired_offers_transition_and_emit_offer_expired(
    any_service: OriginationService,
    uow_factory: Callable[[], UnitOfWork],
    clock: FixedClock,
    borrower: Actor,
    officer: Actor,
) -> None:
    offer = approved(any_service, clock, borrower, officer)
    job = OfferExpiryJob(uow_factory=uow_factory)
    assert offer.offer is not None

    assert job.expire_due_offers(clock.current + timedelta(days=7) - timedelta(seconds=1)) == 0
    assert job.expire_due_offers(clock.current + timedelta(days=7)) == 1

    assert any_service.get(officer, offer.id).status == "offer_expired"
    assert events(uow_factory, offer.id)[-1] == "OfferExpired"


def test_non_expired_and_accepted_offers_are_untouched_and_second_run_is_zero(
    any_service: OriginationService,
    uow_factory: Callable[[], UnitOfWork],
    clock: FixedClock,
    borrower: Actor,
    officer: Actor,
) -> None:
    from .test_lifecycle_service import accept_cmd
    from .test_origination_service import decide_cmd, submit_cmd

    accepted = approved(any_service, clock, borrower, officer)
    any_service.accept_offer(borrower, accept_cmd(accepted))
    clock.current += timedelta(days=3)
    fresh_app = any_service.submit(borrower, submit_cmd("k-fresh"))
    fresh = any_service.decide(officer, decide_cmd(fresh_app.id, key="d-fresh"))
    job = OfferExpiryJob(uow_factory=uow_factory)

    # Day 7 after the first offer: it was accepted; the second offer has 3 days left.
    assert job.expire_due_offers(clock.current + timedelta(days=4)) == 0
    assert any_service.get(officer, accepted.id).status == "offer_accepted"
    assert any_service.get(officer, fresh.id).status == "approved"

    assert job.expire_due_offers(clock.current + timedelta(days=7)) == 1
    assert job.expire_due_offers(clock.current + timedelta(days=8)) == 0


def test_cli_expire_offers_runs_against_the_configured_store(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.delenv("DATABASE_URL", raising=False)

    assert cli(["expire-offers"]) == 0
    assert "expired 0 offers" in capsys.readouterr().out
    assert cli(["no-such-command"]) == 2


def test_demo_seed_creates_one_application_in_each_status(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("LENDING_SEED_DEMO", "1")

    with TestClient(create_dev_app()) as client:
        items = client.get("/v1/loan-applications", headers=OFFICER).json()["items"]

    assert sorted(item["status"] for item in items) == sorted(
        ["submitted", "in_review", "approved", "offer_accepted", "rejected", "offer_expired"]
    )


def test_no_demo_seed_unless_asked(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LENDING_ENV", "development")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("LENDING_SEED_DEMO", raising=False)

    with TestClient(create_dev_app()) as client:
        assert client.get("/v1/loan-applications", headers=OFFICER).json()["items"] == []


def test_offers_expiring_contract_lists_open_offers_due_soon(
    any_service: OriginationService,
    clock: FixedClock,
    borrower: Actor,
    officer: Actor,
) -> None:
    offer = approved(any_service, clock, borrower, officer)
    assert offer.offer is not None
    now = clock.current
    assert any_service.offers_expiring(now, now + timedelta(days=1)) == []
    soon = now + timedelta(days=6, hours=12)
    [facts] = any_service.offers_expiring(soon, soon + timedelta(days=1))
    assert (facts.application_id, facts.borrower_id) == (offer.id, borrower.id)
    assert facts.currency == "UGX" and facts.expires_at == offer.offer.expires_at
    later = now + timedelta(days=8)  # already past expiry: not "expiring"
    assert any_service.offers_expiring(later, later + timedelta(days=1)) == []
