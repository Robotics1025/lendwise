"""Texted sign-in codes (ADR 0034)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from lending.identity.application.errors import InvalidOrExpiredCode, InvalidPhoneToken
from lending.identity.application.phone_codes import (
    CodesUnavailable,
    CodeTokenVerifier,
    PhoneCodeService,
    TooManyCodes,
)
from lending.identity.application.ports import PhoneIdentity
from lending.identity.infrastructure.phone_codes import InMemoryPhoneCodeStore

SECRET = b"x" * 32


class Clock:
    def __init__(self) -> None:
        self.at = datetime(2026, 12, 3, 9, 0, tzinfo=UTC)

    def now(self) -> datetime:
        return self.at

    def advance(self, **kw: float) -> None:
        self.at += timedelta(**kw)


class Sms:
    def __init__(self, fail: bool = False) -> None:
        self.sent: list[tuple[str, str]] = []
        self.fail = fail

    def send(self, phone: str, text: str) -> None:
        if self.fail:
            raise RuntimeError("down")
        self.sent.append((phone, text))


def _service(
    sms: Sms | None = None, clock: Clock | None = None, **kw: object
) -> tuple[PhoneCodeService, Sms, Clock]:
    sms = Sms() if sms is None else sms
    clock = clock or Clock()
    return PhoneCodeService(InMemoryPhoneCodeStore(), sms, clock, SECRET, **kw), sms, clock  # type: ignore[arg-type]


def _code(sms: Sms) -> str:
    return sms.sent[-1][1][:6]


def test_texts_a_code_and_a_right_code_gives_a_phone_token() -> None:
    service, sms, clock = _service()
    sent = service.send("0772 123456")
    assert sent.phone == "+256772123456"
    assert sms.sent[0][0] == "+256772123456"
    token = service.verify("0772123456", _code(sms)).id_token
    who = CodeTokenVerifier(SECRET, clock).verify(token)
    assert who == PhoneIdentity(subject="sms:+256772123456", phone_number="+256772123456")


def test_a_code_works_once() -> None:
    service, sms, _ = _service()
    service.send("0772123456")
    code = _code(sms)
    service.verify("0772123456", code)
    with pytest.raises(InvalidOrExpiredCode):
        service.verify("0772123456", code)


def test_wrong_codes_lock_after_five_tries() -> None:
    service, sms, _ = _service()
    service.send("0772123456")
    right = _code(sms)
    wrong = "000000" if right != "000000" else "111111"
    for _ in range(5):
        with pytest.raises(InvalidOrExpiredCode):
            service.verify("0772123456", wrong)
    with pytest.raises(InvalidOrExpiredCode):
        service.verify("0772123456", right)


def test_codes_expire_after_five_minutes() -> None:
    service, sms, clock = _service()
    service.send("0772123456")
    clock.advance(minutes=5)
    with pytest.raises(InvalidOrExpiredCode):
        service.verify("0772123456", _code(sms))


def test_resend_waits_30_seconds_and_five_an_hour() -> None:
    service, _, clock = _service()
    service.send("0772123456")
    with pytest.raises(TooManyCodes):
        service.send("0772123456")
    for _ in range(4):
        clock.advance(seconds=31)
        service.send("0772123456")
    clock.advance(seconds=31)
    with pytest.raises(TooManyCodes):
        service.send("0772123456")


def test_server_wide_cap() -> None:
    service, _, _ = _service(hourly_cap=2)
    service.send("0772000001")
    service.send("0772000002")
    with pytest.raises(CodesUnavailable):
        service.send("0772000003")


def test_test_numbers_use_their_fixed_code_and_send_nothing() -> None:
    service, sms, _ = _service(None, None, test_codes={"+256700000001": "123456"})
    service.send("0700000001")
    assert sms.sent == []
    assert service.verify("0700000001", "123456").id_token.startswith("otp1.+256700000001.")


def test_provider_failure_is_a_503() -> None:
    service, _, _ = _service(Sms(fail=True))
    with pytest.raises(CodesUnavailable):
        service.send("0772123456")


def test_only_uganda_numbers() -> None:
    service, _, _ = _service()
    with pytest.raises(InvalidPhoneToken):
        service.send("+254712345678")


def test_tokens_expire_and_cannot_be_forged() -> None:
    service, _, clock = _service()
    token = service.token_for("+256772123456", clock.now() + timedelta(minutes=15))
    verifier = CodeTokenVerifier(SECRET, clock)
    forged = token.replace("+256772123456", "+256772999999")
    with pytest.raises(InvalidPhoneToken):
        verifier.verify(forged)
    with pytest.raises(InvalidPhoneToken):
        CodeTokenVerifier(b"y" * 32, clock).verify(token)
    clock.advance(minutes=15)
    with pytest.raises(InvalidPhoneToken):
        verifier.verify(token)


def test_other_tokens_go_to_the_fallback() -> None:
    class Firebase:
        def verify(self, id_token: str) -> PhoneIdentity:
            return PhoneIdentity("fb", "+256772123456")

    assert CodeTokenVerifier(SECRET, Clock(), Firebase()).verify("eyJ...").subject == "fb"
    with pytest.raises(InvalidPhoneToken):
        CodeTokenVerifier(SECRET, Clock()).verify("eyJ...")


def test_short_secret_refused() -> None:
    with pytest.raises(ValueError):
        PhoneCodeService(InMemoryPhoneCodeStore(), Sms(), Clock(), b"short")
