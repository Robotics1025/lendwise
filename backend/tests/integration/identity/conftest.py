from __future__ import annotations

import re
from collections.abc import Callable, Iterator
from typing import TYPE_CHECKING

import pytest
from argon2 import PasswordHasher

from lending.identity.application.errors import InvalidGoogleToken
from lending.identity.application.ports import GoogleIdentity, UnitOfWork
from lending.identity.application.service import IdentityService
from lending.identity.application.settings import IdentitySettings, StaffSettings
from lending.identity.application.staff_service import StaffService
from lending.identity.application.views import SessionView
from lending.identity.infrastructure.fake_sms import InMemoryPhoneTokenVerifier
from lending.identity.infrastructure.in_memory import InMemoryIdentityStore
from lending.identity.infrastructure.mail import InMemoryEmailSender
from lending.identity.infrastructure.passwords import Argon2PasswordHasher
from tests.integration.conftest import truncate_all
from tests.support import FixedClock, load_config

if TYPE_CHECKING:
    from sqlalchemy import Engine

LINK = re.compile(r"/verify-email\?token=([A-Za-z0-9_-]+)")
CODE = re.compile(r"verification code is ([0-9]{6})")
INVITE_LINK = re.compile(r"http://admin\.test/set-password\?token=([A-Za-z0-9_-]+)")
PASSWORD = "correct horse battery"


class FakeGoogle:
    """Stands in for Firebase ID-token verification: token string -> identity."""

    def __init__(self) -> None:
        self.identities: dict[str, GoogleIdentity] = {}

    def verify(self, id_token: str) -> GoogleIdentity:
        if id_token not in self.identities:
            raise InvalidGoogleToken("unknown test token")
        return self.identities[id_token]


@pytest.fixture(params=["memory", pytest.param("postgres", marks=pytest.mark.postgres)])
def identity_uow(request: pytest.FixtureRequest) -> Iterator[Callable[[], UnitOfWork]]:
    """Each identity test runs against the in-memory store and against PostgreSQL."""
    if request.param == "memory":
        yield InMemoryIdentityStore().unit_of_work
        return
    from lending.identity.infrastructure.postgres import PostgresIdentityStore

    engine: Engine = request.getfixturevalue("engine")
    truncate_all(engine)
    yield PostgresIdentityStore(engine).unit_of_work
    truncate_all(engine)


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock()


@pytest.fixture
def mailbox() -> InMemoryEmailSender:
    return InMemoryEmailSender()


@pytest.fixture
def google() -> FakeGoogle:
    return FakeGoogle()


def fast_hasher() -> Argon2PasswordHasher:
    # Argon2id with small costs keeps tests quick; production uses argon2-cffi defaults.
    return Argon2PasswordHasher(PasswordHasher(time_cost=1, memory_cost=8, parallelism=1))


def settings() -> IdentitySettings:
    return IdentitySettings(
        borrower_portal_url="http://portal.test/",
        notice_versions=load_config("consents.json")["notices"],
        districts=frozenset(load_config("uganda_districts.json")["districts"]),
    )


@pytest.fixture
def identity(
    identity_uow: Callable[[], UnitOfWork],
    clock: FixedClock,
    mailbox: InMemoryEmailSender,
    google: FakeGoogle,
) -> IdentityService:
    return IdentityService(
        uow_factory=identity_uow,
        clock=clock,
        hasher=fast_hasher(),
        email=mailbox,
        settings=settings(),
        google=google,
        # Email borrowers prove their payout phone before applying (ADR 0022).
        phone=InMemoryPhoneTokenVerifier(),
    )


def last_link_token(mailbox: InMemoryEmailSender) -> str:
    return LINK.findall(mailbox.sent[-1].body)[-1]


def last_code(mailbox: InMemoryEmailSender) -> str:
    """The 6-digit sign-up code in the latest email."""
    return CODE.findall(mailbox.sent[-1].body)[-1]


def sign_up(identity: IdentityService, mailbox: InMemoryEmailSender, email: str) -> SessionView:
    """The three sign-up steps: email, emailed code, password. Returns the code's session."""
    identity.signup(email)
    session = identity.verify_email_code(email, last_code(mailbox))
    actor = identity.resolve(session.token)
    assert actor is not None
    identity.set_first_password(actor, PASSWORD)
    return session


@pytest.fixture
def staff(
    identity_uow: Callable[[], UnitOfWork], clock: FixedClock, mailbox: InMemoryEmailSender
) -> StaffService:
    """Staff administration sharing the identity store (and its sessions) with `identity`."""
    return StaffService(
        uow_factory=identity_uow,
        clock=clock,
        hasher=fast_hasher(),
        email=mailbox,
        settings=StaffSettings(admin_portal_url="http://admin.test/"),
    )


def last_invite_token(mailbox: InMemoryEmailSender) -> str:
    return INVITE_LINK.findall(mailbox.sent[-1].body)[-1]
