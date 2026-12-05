"""Stores for texted sign-in codes (ADR 0034): in memory for tests and development, Postgres
for everything else so every server instance sees the same codes, tries and limits."""

from __future__ import annotations

import threading
from dataclasses import replace
from datetime import datetime

from sqlalchemy import Engine, func, insert, select, update

from lending.identity.application.phone_codes import PhoneCode
from lending.identity.infrastructure.postgres import phone_codes


class InMemoryPhoneCodeStore:
    def __init__(self) -> None:
        self._codes: list[PhoneCode] = []
        self._lock = threading.Lock()

    def add(self, code: PhoneCode) -> None:
        with self._lock:
            self._codes.append(code)

    def latest(self, phone: str) -> PhoneCode | None:
        with self._lock:
            mine = [c for c in self._codes if c.phone == phone]
        return max(mine, key=lambda c: c.created_at) if mine else None

    def update(self, code: PhoneCode) -> None:
        with self._lock:
            self._codes = [replace(code) if c.id == code.id else c for c in self._codes]

    def count_since(self, since: datetime, phone: str | None = None) -> int:
        with self._lock:
            return sum(1 for c in self._codes if c.created_at >= since and phone in (None, c.phone))


class PostgresPhoneCodeStore:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def add(self, code: PhoneCode) -> None:
        with self._engine.begin() as conn:
            conn.execute(
                insert(phone_codes).values(
                    id=code.id,
                    phone=code.phone,
                    digest=code.digest,
                    created_at=code.created_at,
                    expires_at=code.expires_at,
                    attempts=code.attempts,
                    used=code.used,
                )
            )

    def latest(self, phone: str) -> PhoneCode | None:
        with self._engine.connect() as conn:
            row = conn.execute(
                select(phone_codes)
                .where(phone_codes.c.phone == phone)
                .order_by(phone_codes.c.created_at.desc())
                .limit(1)
            ).first()
        if row is None:
            return None
        return PhoneCode(
            row.id, row.phone, row.digest, row.created_at, row.expires_at, row.attempts, row.used
        )

    def update(self, code: PhoneCode) -> None:
        with self._engine.begin() as conn:
            conn.execute(
                update(phone_codes)
                .where(phone_codes.c.id == code.id)
                .values(attempts=code.attempts, used=code.used)
            )

    def count_since(self, since: datetime, phone: str | None = None) -> int:
        query = (
            select(func.count()).select_from(phone_codes).where(phone_codes.c.created_at >= since)
        )
        if phone is not None:
            query = query.where(phone_codes.c.phone == phone)
        with self._engine.connect() as conn:
            return int(conn.execute(query).scalar_one())
