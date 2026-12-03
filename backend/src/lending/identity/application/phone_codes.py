"""Sign-in codes sent by our own SMS provider (ADR 0034).

A borrower asks for a code for a Uganda number; we text a 6-digit code and keep only an HMAC of
it. A right code within 5 minutes and 5 tries returns a short-lived signed phone token, which
the existing phone endpoints accept exactly like a Firebase phone ID token. Limits keep the SMS
bill and guessing in check: one code per number every 30 seconds, 5 an hour per number, and a
server-wide hourly cap. Test numbers (configured, never real) get a fixed code and no SMS.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from typing import Protocol
from uuid import UUID, uuid4

from lending.identity.application.errors import InvalidOrExpiredCode, InvalidPhoneToken
from lending.identity.application.ports import PhoneIdentity, PhoneTokenVerifier
from lending.identity.domain.account import InvalidAccount, normalise_login_phone
from lending.shared.application.errors import CodedError
from lending.shared.application.ports import Clock

CODE_TTL = timedelta(minutes=5)
TOKEN_TTL = timedelta(minutes=15)
MAX_ATTEMPTS = 5
RESEND_AFTER = timedelta(seconds=30)
PER_NUMBER_HOURLY = 5
TOKEN_PREFIX = "otp1."


class TooManyCodes(CodedError):
    status_code = 429
    error_code = "too_many_codes"


class CodesUnavailable(CodedError):
    status_code = 503
    error_code = "sms_unavailable"


class CodeSender(Protocol):
    def send(self, phone: str, text: str) -> None:
        """Text one message; raise when the provider did not accept it."""
        ...


@dataclass(frozen=True, slots=True)
class PhoneCode:
    id: UUID
    phone: str
    digest: str
    created_at: datetime
    expires_at: datetime
    attempts: int = 0
    used: bool = False


class PhoneCodeStore(Protocol):
    def add(self, code: PhoneCode) -> None: ...
    def latest(self, phone: str) -> PhoneCode | None: ...
    def update(self, code: PhoneCode) -> None: ...
    def count_since(self, since: datetime, phone: str | None = None) -> int: ...


@dataclass(frozen=True, slots=True)
class CodeSent:
    phone: str
    expires_in: int
    resend_after: int


@dataclass(frozen=True, slots=True)
class CodeVerified:
    id_token: str


def _phone(raw: str) -> str:
    try:
        return normalise_login_phone(raw)
    except InvalidAccount:
        raise InvalidPhoneToken("use a Uganda mobile number like 0772123456") from None


class PhoneCodeService:
    def __init__(
        self,
        store: PhoneCodeStore,
        sender: CodeSender | None,
        clock: Clock,
        secret: bytes,
        *,
        test_codes: dict[str, str] | None = None,
        hourly_cap: int = 300,
        app_name: str = "LendWise",
    ) -> None:
        if len(secret) < 32:
            raise ValueError("the phone code secret must be at least 32 bytes")
        self._store = store
        self._sender = sender
        self._clock = clock
        self._secret = secret
        self._tests = {_phone(k): v for k, v in (test_codes or {}).items()}
        self._cap = hourly_cap
        self._app = app_name

    def _digest(self, phone: str, code: str) -> str:
        return hmac.new(self._secret, f"code|{phone}|{code}".encode(), hashlib.sha256).hexdigest()

    def send(self, raw_phone: str) -> CodeSent:
        phone = _phone(raw_phone)
        now = self._clock.now()
        last = self._store.latest(phone)
        if last is not None and now - last.created_at < RESEND_AFTER:
            wait = int((RESEND_AFTER - (now - last.created_at)).total_seconds()) + 1
            raise TooManyCodes(f"wait {wait} seconds before asking for another code")
        hour_ago = now - timedelta(hours=1)
        if self._store.count_since(hour_ago, phone) >= PER_NUMBER_HOURLY:
            raise TooManyCodes("too many codes for this number; try again in an hour")
        test = self._tests.get(phone)
        if test is None:
            if self._sender is None:
                raise CodesUnavailable("SMS codes are not configured on this server")
            if self._store.count_since(hour_ago) >= self._cap:
                raise CodesUnavailable("we can't send codes right now; try again shortly")
        code = test or f"{secrets.randbelow(1_000_000):06d}"
        self._store.add(PhoneCode(uuid4(), phone, self._digest(phone, code), now, now + CODE_TTL))
        if test is None:
            assert self._sender is not None
            try:
                self._sender.send(
                    phone,
                    f"{code} is your {self._app} code. It expires in 5 minutes. "
                    "Never share it with anyone, even LendWise staff.",
                )
            except Exception:
                raise CodesUnavailable("we couldn't send the code; try again") from None
        return CodeSent(phone, int(CODE_TTL.total_seconds()), int(RESEND_AFTER.total_seconds()))

    def verify(self, raw_phone: str, code: str) -> CodeVerified:
        phone = _phone(raw_phone)
        now = self._clock.now()
        last = self._store.latest(phone)
        bad = InvalidOrExpiredCode("That code is wrong or has expired.")
        if last is None or last.used or now >= last.expires_at or last.attempts >= MAX_ATTEMPTS:
            raise bad
        if not hmac.compare_digest(last.digest, self._digest(phone, code.strip())):
            self._store.update(replace(last, attempts=last.attempts + 1))
            raise bad
        self._store.update(replace(last, used=True))
        return CodeVerified(self.token_for(phone, now + TOKEN_TTL))

    def token_for(self, phone: str, expires_at: datetime) -> str:
        exp = int(expires_at.timestamp())
        return f"{TOKEN_PREFIX}{phone}.{exp}.{self._sign(phone, exp)}"

    def _sign(self, phone: str, exp: int) -> str:
        return hmac.new(self._secret, f"token|{phone}|{exp}".encode(), hashlib.sha256).hexdigest()


class CodeTokenVerifier:
    """`PhoneTokenVerifier` for tokens from `PhoneCodeService`; other tokens go to `fallback`
    (Firebase), so app versions that still use Firebase keep working."""

    def __init__(
        self, secret: bytes, clock: Clock, fallback: PhoneTokenVerifier | None = None
    ) -> None:
        self._secret = secret
        self._clock = clock
        self._fallback = fallback

    def verify(self, id_token: str) -> PhoneIdentity:
        if not id_token.startswith(TOKEN_PREFIX):
            if self._fallback is None:
                raise InvalidPhoneToken("invalid phone verification token")
            return self._fallback.verify(id_token)
        try:
            phone, exp_text, sig = id_token.removeprefix(TOKEN_PREFIX).split(".")
            exp = int(exp_text)
        except ValueError:
            raise InvalidPhoneToken("invalid phone verification token") from None
        want = hmac.new(self._secret, f"token|{phone}|{exp}".encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, want) or self._clock.now().timestamp() >= exp:
            raise InvalidPhoneToken("invalid or expired phone verification token")
        return PhoneIdentity(subject=f"sms:{phone}", phone_number=phone)
