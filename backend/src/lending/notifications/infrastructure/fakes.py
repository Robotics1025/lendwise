"""Fake senders that record what they would have sent (tests and development only).

Production refuses to start with any of them (`check_production_settings`). The SMS port has no
real adapter yet: no SMS provider has been chosen (ADR 0012), so SMS is `fake` in development
and `off` everywhere else.
"""

from __future__ import annotations

import logging
import threading
from collections.abc import Mapping
from dataclasses import dataclass, field

from lending.notifications.application.ports import PushResult, PushStatus

log = logging.getLogger("lending.notifications.fake")


@dataclass(frozen=True, slots=True)
class SentPush:
    token: str
    title: str
    body: str
    data: dict[str, str]


@dataclass(frozen=True, slots=True)
class SentSms:
    phone: str
    text: str


@dataclass(frozen=True, slots=True)
class SentEmail:
    to: str
    subject: str
    body: str


@dataclass
class FakePushSender:
    """Records pushes. Tokens in `invalid_tokens` answer "token invalid"; `failing` fails all."""

    sent: list[SentPush] = field(default_factory=list)
    invalid_tokens: set[str] = field(default_factory=set)
    failing: bool = False
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def send(self, token: str, title: str, body: str, data: Mapping[str, str]) -> PushResult:
        if token in self.invalid_tokens:
            return PushResult(PushStatus.TOKEN_INVALID, "unregistered")
        if self.failing:
            return PushResult(PushStatus.FAILED, "fake failure")
        with self._lock:
            self.sent.append(SentPush(token, title, body, dict(data)))
        log.info("FAKE PUSH (not sent) title=%s", title)
        return PushResult(PushStatus.SENT)


@dataclass
class FakeSmsSender:
    sent: list[SentSms] = field(default_factory=list)
    failing: bool = False

    def send(self, phone: str, text: str) -> None:
        if self.failing:
            raise ConnectionError("fake SMS failure")
        self.sent.append(SentSms(phone, text))
        log.info("FAKE SMS (not sent): %s", text)


@dataclass
class FakeEmailSender:
    sent: list[SentEmail] = field(default_factory=list)

    def send(self, *, to: str, subject: str, body: str) -> None:
        self.sent.append(SentEmail(to, subject, body))
        log.info("FAKE EMAIL (not sent) subject=%s", subject)
