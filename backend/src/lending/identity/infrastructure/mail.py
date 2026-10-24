"""Email adapters for the `EmailSender` port.

`SmtpEmailSender` sends through SMTP with STARTTLS (the client uses Gmail SMTP with an App
Password). `ConsoleEmailSender` is for development when no SMTP password is configured: it logs
the message, including the verification link, instead of sending it. `InMemoryEmailSender` keeps
messages for tests.
"""

from __future__ import annotations

import logging
import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage

logger = logging.getLogger("lending.identity.mail")


@dataclass(frozen=True, slots=True)
class SentEmail:
    to: str
    subject: str
    body: str


class InMemoryEmailSender:
    def __init__(self) -> None:
        self.sent: list[SentEmail] = []

    def send(self, *, to: str, subject: str, body: str) -> None:
        self.sent.append(SentEmail(to, subject, body))


class ConsoleEmailSender:
    """DEVELOPMENT ONLY: logs instead of sending."""

    def send(self, *, to: str, subject: str, body: str) -> None:
        logger.warning("DEV EMAIL (not sent) to=%s subject=%s\n%s", to, subject, body)


@dataclass(frozen=True, slots=True)
class SmtpSettings:
    host: str
    port: int
    username: str
    password: str
    sender: str  # e.g. "LendWise <name@gmail.com>"
    starttls: bool = True
    timeout_seconds: float = 15.0


class SmtpEmailSender:
    def __init__(self, settings: SmtpSettings) -> None:
        self._settings = settings

    def send(self, *, to: str, subject: str, body: str) -> None:
        s = self._settings
        message = EmailMessage()
        message["From"] = s.sender
        message["To"] = to
        message["Subject"] = subject
        message.set_content(body)
        with smtplib.SMTP(s.host, s.port, timeout=s.timeout_seconds) as smtp:
            if s.starttls:
                smtp.starttls(context=ssl.create_default_context())
            if s.username:
                smtp.login(s.username, s.password)
            smtp.send_message(message)
