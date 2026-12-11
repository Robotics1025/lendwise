"""Notification channel configuration: fakes only in development (ADR 0012)."""

from __future__ import annotations

import pytest

from lending.main import (
    ConfigurationError,
    check_production_settings,
    notification_senders_from_env,
)
from lending.notifications.infrastructure.africastalking import AfricasTalkingSms
from lending.notifications.infrastructure.fakes import (
    FakeEmailSender,
    FakePushSender,
    FakeSmsSender,
)
from lending.notifications.infrastructure.fcm import FcmPushSender
from lending.notifications.infrastructure.smtp_email import SmtpEmailSender
from tests.integration.test_production_app import production_env  # noqa: F401 - fixture

NOTIFY_ENV = (
    "NOTIFY_PUSH",
    "NOTIFY_SMS",
    "NOTIFY_EMAIL",
    "FCM_SERVICE_ACCOUNT_JSON",
    "FCM_SERVICE_ACCOUNT_FILE",
    "SMTP_PASSWORD",
    "AFRICASTALKING_USERNAME",
    "AFRICASTALKING_API_KEY",
    "LENDING_ALLOW_LIVE_SMS",
)


@pytest.fixture(autouse=True)
def clean(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in NOTIFY_ENV:
        monkeypatch.delenv(name, raising=False)


@pytest.mark.parametrize("name", ["NOTIFY_PUSH", "NOTIFY_SMS", "NOTIFY_EMAIL"])
def test_production_refuses_fake_channels(
    production_env: pytest.MonkeyPatch,  # noqa: F811
    name: str,
) -> None:
    production_env.setenv(name, "fake")
    with pytest.raises(ConfigurationError, match=f"{name}=fake is for create_dev_app only"):
        check_production_settings()


def test_production_refuses_unknown_values_and_fcm_without_a_key(
    production_env: pytest.MonkeyPatch,  # noqa: F811
) -> None:
    production_env.setenv("NOTIFY_SMS", "twilio")
    production_env.setenv("NOTIFY_PUSH", "fcm")
    with pytest.raises(ConfigurationError) as error:
        check_production_settings()
    assert "NOTIFY_SMS must be one of" in str(error.value)
    assert "NOTIFY_PUSH=fcm needs FCM_SERVICE_ACCOUNT_JSON" in str(error.value)


def test_production_defaults_need_no_new_settings(
    production_env: pytest.MonkeyPatch,  # noqa: F811
) -> None:
    check_production_settings()
    senders = notification_senders_from_env(fake_allowed=False)
    assert senders.push is None and senders.sms is None
    assert isinstance(senders.email, SmtpEmailSender)


def test_fakes_are_never_built_outside_development(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("NOTIFY_PUSH", "fake")
    with pytest.raises(ConfigurationError):
        notification_senders_from_env(fake_allowed=False)


def test_development_defaults_to_fakes(monkeypatch: pytest.MonkeyPatch) -> None:
    senders = notification_senders_from_env(fake_allowed=True)
    assert isinstance(senders.push, FakePushSender)
    assert isinstance(senders.sms, FakeSmsSender)
    assert isinstance(senders.email, FakeEmailSender)
    monkeypatch.setenv("NOTIFY_SMS", "off")
    monkeypatch.setenv("NOTIFY_EMAIL", "off")
    off = notification_senders_from_env(fake_allowed=True)
    assert off.sms is None and off.email is None


def test_fcm_is_used_when_its_key_is_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    from tests.unit.notifications.test_fcm import PEM

    monkeypatch.setenv(
        "FCM_SERVICE_ACCOUNT_JSON",
        '{"project_id": "p", "client_email": "e@p.example.test", "private_key": '
        + repr(PEM).replace("'", '"')
        + "}",
    )
    senders = notification_senders_from_env(fake_allowed=False)
    assert isinstance(senders.push, FcmPushSender)


def test_africastalking_sandbox_in_development(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("NOTIFY_SMS", "africastalking")
    monkeypatch.setenv("AFRICASTALKING_USERNAME", "sandbox")
    monkeypatch.setenv("AFRICASTALKING_API_KEY", "sandbox-key")
    assert isinstance(notification_senders_from_env(fake_allowed=True).sms, AfricasTalkingSms)


def test_development_never_sends_live_sms(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("NOTIFY_SMS", "africastalking")
    monkeypatch.setenv("AFRICASTALKING_USERNAME", "lendwise")
    monkeypatch.setenv("AFRICASTALKING_API_KEY", "live-key")
    with pytest.raises(ConfigurationError, match="only use the Africa's Talking sandbox"):
        notification_senders_from_env(fake_allowed=True)


def test_development_can_send_live_sms_when_explicitly_allowed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("NOTIFY_SMS", "africastalking")
    monkeypatch.setenv("AFRICASTALKING_USERNAME", "lendwise")
    monkeypatch.setenv("AFRICASTALKING_API_KEY", "live-key")
    monkeypatch.setenv("LENDING_ALLOW_LIVE_SMS", "1")
    assert isinstance(notification_senders_from_env(fake_allowed=True).sms, AfricasTalkingSms)


def test_africastalking_needs_its_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("NOTIFY_SMS", "africastalking")
    with pytest.raises(
        ConfigurationError, match="AFRICASTALKING_USERNAME and AFRICASTALKING_API_KEY"
    ):
        notification_senders_from_env(fake_allowed=False)
