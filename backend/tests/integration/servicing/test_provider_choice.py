"""Which mobile money provider the app wires, and whether payouts may move money."""

from __future__ import annotations

import pytest

from lending.main import mobile_money_from_env
from lending.servicing.infrastructure.fake_mobile_money import (
    FakeMobileMoney,
    UnconfiguredMobileMoney,
)
from lending.servicing.infrastructure.iotec import IotecMobileMoney

IOTEC = {"IOTEC_CLIENT_ID": "c", "IOTEC_CLIENT_SECRET": "s", "IOTEC_WALLET_ID": "w"}


@pytest.fixture(autouse=True)
def clean(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in (
        *IOTEC,
        "IOTEC_MODE",
        "LENDING_PAYOUTS_APPROVED",
        "LENDING_FAKE_MOBILE_MONEY",
        "LENDING_MOBILE_MONEY",
        "FLUTTERWAVE_SECRET_KEY",
    ):
        monkeypatch.delenv(name, raising=False)


def use_iotec(monkeypatch: pytest.MonkeyPatch, **extra: str) -> None:
    for name, value in {**IOTEC, **extra}.items():
        monkeypatch.setenv(name, value)


def test_development_without_iotec_uses_the_fake() -> None:
    money, enabled = mobile_money_from_env(fake_allowed=True)
    assert isinstance(money, FakeMobileMoney) and enabled


def test_production_without_a_provider_holds_payouts() -> None:
    money, enabled = mobile_money_from_env(fake_allowed=False)
    assert isinstance(money, UnconfiguredMobileMoney) and not enabled


def test_iotec_sandbox_runs_only_in_development(monkeypatch: pytest.MonkeyPatch) -> None:
    use_iotec(monkeypatch)
    assert mobile_money_from_env(fake_allowed=True)[1] is True
    money, enabled = mobile_money_from_env(fake_allowed=False)
    assert isinstance(money, IotecMobileMoney) and not enabled


def test_live_iotec_needs_a_human_approval(monkeypatch: pytest.MonkeyPatch) -> None:
    use_iotec(monkeypatch, IOTEC_MODE="live")
    assert mobile_money_from_env(fake_allowed=True)[1] is False
    monkeypatch.setenv("LENDING_PAYOUTS_APPROVED", "1")
    assert mobile_money_from_env(fake_allowed=False)[1] is True


def test_flutterwave_test_keys_run_online_only_once_payouts_are_approved(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from lending.servicing.infrastructure.flutterwave import FlutterwaveMobileMoney

    monkeypatch.setenv("FLUTTERWAVE_SECRET_KEY", "FLWSECK_TEST-x")
    money, enabled = mobile_money_from_env(fake_allowed=True)
    assert isinstance(money, FlutterwaveMobileMoney) and enabled
    assert mobile_money_from_env(fake_allowed=False)[1] is False
    monkeypatch.setenv("LENDING_PAYOUTS_APPROVED", "1")
    money, enabled = mobile_money_from_env(fake_allowed=False)
    assert isinstance(money, FlutterwaveMobileMoney) and enabled


def test_live_flutterwave_needs_a_human_approval(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FLUTTERWAVE_SECRET_KEY", "FLWSECK-live")
    assert mobile_money_from_env(fake_allowed=True)[1] is False
    monkeypatch.setenv("LENDING_PAYOUTS_APPROVED", "1")
    assert mobile_money_from_env(fake_allowed=False)[1] is True


def test_the_fake_can_be_chosen_while_keys_are_present(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FLUTTERWAVE_SECRET_KEY", "FLWSECK_TEST-x")
    monkeypatch.setenv("LENDING_MOBILE_MONEY", "fake")
    assert isinstance(mobile_money_from_env(fake_allowed=True)[0], FakeMobileMoney)


def test_iotec_sandbox_runs_online_only_once_payouts_are_approved(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for name in ("FLUTTERWAVE_SECRET_KEY", "LENDING_MOBILE_MONEY", "LENDING_PAYOUTS_APPROVED"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("IOTEC_CLIENT_ID", "id")
    monkeypatch.setenv("IOTEC_CLIENT_SECRET", "secret")
    monkeypatch.setenv("IOTEC_WALLET_ID", "wallet")
    monkeypatch.setenv("IOTEC_MODE", "sandbox")
    _, enabled = mobile_money_from_env(fake_allowed=False)
    assert enabled is False
    monkeypatch.setenv("LENDING_PAYOUTS_APPROVED", "1")
    _, enabled = mobile_money_from_env(fake_allowed=False)
    assert enabled is True
