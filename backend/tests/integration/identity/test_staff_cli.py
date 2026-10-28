"""`python -m lending.main create-staff` and the demo seed (no staff with known passwords)."""

from __future__ import annotations

import io
import re
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

import pytest

from lending.identity.application.ports import UnitOfWork
from lending.identity.application.staff_service import StaffService
from lending.identity.infrastructure.in_memory import InMemoryIdentityStore
from lending.identity.infrastructure.mail import InMemoryEmailSender
from lending.main import (
    cli,
    create_staff_command,
    identity_verification_service,
    seed_demo_borrower,
    staff_settings,
)
from tests.support import FixedClock
from tests.support_kyc import encrypted_memory_store

from .conftest import PASSWORD

BACKEND = Path(__file__).resolve().parents[3]
LINK = re.compile(r"^http://admin\.test/set-password\?token=([A-Za-z0-9_-]{43})$", re.MULTILINE)


def run(staff: StaffService, **kwargs: str) -> tuple[int, str]:
    out = io.StringIO()
    code = create_staff_command(staff, out=out, **kwargs)
    return code, out.getvalue()


def test_create_staff_prints_the_one_time_link_and_emails_it(
    staff: StaffService, mailbox: InMemoryEmailSender
) -> None:
    code, output = run(staff, email="root@lendwise.test", name="Root Admin", roles="admin")

    assert code == 0
    [token] = LINK.findall(output)
    assert "created staff account" in output and "72 hours" in output
    [message] = mailbox.sent
    assert message.to == "root@lendwise.test" and token in message.body
    session = staff.set_password(token, PASSWORD)
    assert session.me.roles == ("admin",)


def test_create_staff_accepts_several_roles(staff: StaffService) -> None:
    code, output = run(
        staff, email="ops@lendwise.test", name="Ops Lead", roles="operations, auditor"
    )
    assert code == 0
    assert "(auditor,operations)" in output


@pytest.mark.parametrize(
    ("roles", "email"),
    [("borrower", "x@lendwise.test"), ("", "x@lendwise.test"), ("admin", "not-an-email")],
)
def test_create_staff_rejects_bad_input(
    staff: StaffService, capsys: pytest.CaptureFixture[str], roles: str, email: str
) -> None:
    code, output = run(staff, email=email, name="Root Admin", roles=roles)
    assert code == 1
    assert output == ""
    assert capsys.readouterr().err.startswith("error:")


def test_create_staff_again_reissues_a_link_without_changing_roles(
    staff: StaffService,
) -> None:
    run(staff, email="root@lendwise.test", name="Root Admin", roles="admin")
    code, output = run(staff, email="root@lendwise.test", name="Root Admin", roles="auditor")
    assert code == 0
    assert "already has a staff account (roles: admin)" in output
    assert len(LINK.findall(output)) == 1


def test_cli_create_staff_needs_a_database(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert cli(["create-staff", "--email", "a@b.co", "--name", "Ab", "--roles", "admin"]) == 2
    assert "DATABASE_URL" in capsys.readouterr().err
    assert cli(["create-staff", "--email", "a@b.co"]) == 2  # missing options


def test_admin_portal_url_defaults_to_localhost_3001(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ADMIN_PORTAL_URL", raising=False)
    assert staff_settings().admin_portal_url == "http://localhost:3001"
    monkeypatch.setenv("ADMIN_PORTAL_URL", "https://admin.example.test/")
    assert staff_settings().admin_portal_url == "https://admin.example.test"


def test_demo_seed_creates_no_staff_and_no_password() -> None:
    store = InMemoryIdentityStore()
    clock = FixedClock()
    uow: Callable[[], UnitOfWork] = store.unit_of_work
    verification = identity_verification_service(uow, clock, encrypted_memory_store()[0])

    seed_demo_borrower(uow, verification, clock)

    accounts = list(store.state.accounts.values())
    assert accounts and all(not a.is_staff for a in accounts)
    assert all(a.password_hash is None for a in accounts)


@pytest.mark.postgres
def test_cli_create_staff_against_postgres(engine: object, monkeypatch: pytest.MonkeyPatch) -> None:
    """The real entry point in a subprocess, against the throwaway test database."""
    from sqlalchemy import Engine

    from tests.integration.conftest import truncate_all

    assert isinstance(engine, Engine)
    truncate_all(engine)
    env = {
        "PATH": "/usr/bin:/bin",
        "DATABASE_URL": engine.url.render_as_string(hide_password=False),
        "ADMIN_PORTAL_URL": "http://admin.test",
    }
    try:
        result = subprocess.run(
            [
                sys.executable,
                "-m",
                "lending.main",
                "create-staff",
                "--email",
                "root@lendwise.test",
                "--name",
                "Root Admin",
                "--roles",
                "admin",
            ],
            cwd=BACKEND,
            env=env,
            capture_output=True,
            text=True,
            timeout=120,
            check=False,
        )
        assert result.returncode == 0, result.stderr
        assert len(LINK.findall(result.stdout)) == 1
        from sqlalchemy import text

        with engine.connect() as conn:
            row = conn.execute(
                text(
                    "SELECT roles, email_verified, password_hash FROM identity.accounts"
                    " WHERE email = 'root@lendwise.test'"
                )
            ).one()
            purposes = conn.execute(
                text("SELECT purpose FROM identity.email_verification_tokens")
            ).scalars()
            assert list(purposes) == ["set_password"]
        assert (row.roles, row.email_verified, row.password_hash) == (["admin"], False, None)
    finally:
        truncate_all(engine)
