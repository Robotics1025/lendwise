"""PostgreSQL notification stores (schema `notifications`, migration 0017).

Each method is one short transaction. Idempotent writes use `ON CONFLICT DO NOTHING` on the
natural keys (`source_key`; `(source_key, channel)`), so concurrent relays cannot double up.
Table definitions must match the migration.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    DateTime,
    Engine,
    Identity,
    Index,
    MetaData,
    Table,
    Text,
    UniqueConstraint,
    delete,
    func,
    select,
    update,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.dialects.postgresql import insert as pg_insert

from lending.notifications.application.ports import (
    Delivery,
    DeliveryPage,
    DeliveryStatus,
    Device,
    NotificationPage,
)
from lending.notifications.domain.notification import (
    Notification,
    NotificationKind,
    Preferences,
)

SCHEMA = "notifications"
metadata = MetaData(schema=SCHEMA)

notifications = Table(
    "notifications",
    metadata,
    Column("seq", BigInteger, Identity(always=True), primary_key=True),
    Column("id", PG_UUID(as_uuid=True), nullable=False, unique=True),
    Column("source_key", Text, nullable=False, unique=True),
    Column("borrower_id", Text, nullable=False),
    Column("kind", Text, nullable=False),
    Column("title", Text, nullable=False),
    Column("body", Text, nullable=False),
    Column("data", JSONB, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("read_at", DateTime(timezone=True), nullable=True),
    Index("ix_notifications_borrower", "borrower_id", "seq"),
)

device_tokens = Table(
    "device_tokens",
    metadata,
    Column("token", Text, primary_key=True),
    Column("borrower_id", Text, nullable=False),
    Column("platform", Text, nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    Index("ix_device_tokens_borrower", "borrower_id"),
)

preferences = Table(
    "preferences",
    metadata,
    Column("borrower_id", Text, primary_key=True),
    Column("push", Boolean, nullable=False),
    Column("sms", Boolean, nullable=False),
    Column("email", Boolean, nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
)

deliveries = Table(
    "deliveries",
    metadata,
    Column("id", BigInteger, Identity(always=True), primary_key=True),
    Column("source_key", Text, nullable=False),
    Column("channel", Text, nullable=False),
    Column("borrower_id", Text, nullable=False),
    Column("kind", Text, nullable=False),
    Column("status", Text, nullable=False),
    Column("detail", Text, nullable=False),
    Column("sent_at", DateTime(timezone=True), nullable=False),
    UniqueConstraint("source_key", "channel", name="uq_deliveries_source_channel"),
    Index("ix_deliveries_borrower", "borrower_id", "id"),
)

relay_cursors = Table(
    "relay_cursors",
    metadata,
    Column("source", Text, primary_key=True),
    Column("position", BigInteger, nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
)


def _utc(value: datetime | None) -> datetime | None:
    return None if value is None else value.astimezone(UTC)


def _notification(row: Any) -> Notification:
    return Notification(
        id=row.id,
        source_key=row.source_key,
        borrower_id=row.borrower_id,
        kind=NotificationKind(row.kind),
        title=row.title,
        body=row.body,
        data={str(k): str(v) for k, v in row.data.items()},
        created_at=row.created_at.astimezone(UTC),
        read_at=_utc(row.read_at),
    )


class PostgresNotificationStore:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine
        self.notifications = _Notifications(engine)
        self.devices = _Devices(engine)
        self.preferences = _Preferences(engine)
        self.deliveries = _Deliveries(engine)
        self.cursors = _Cursors(engine)


class _Notifications:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def add_if_absent(self, notification: Notification) -> bool:
        statement = (
            pg_insert(notifications)
            .values(
                id=notification.id,
                source_key=notification.source_key,
                borrower_id=notification.borrower_id,
                kind=notification.kind.value,
                title=notification.title,
                body=notification.body,
                data=dict(notification.data),
                created_at=notification.created_at,
                read_at=notification.read_at,
            )
            .on_conflict_do_nothing()
            .returning(notifications.c.seq)
        )
        with self._engine.begin() as connection:
            return connection.execute(statement).first() is not None

    def page(self, borrower_id: str, before: int | None, limit: int) -> NotificationPage:
        c = notifications.c
        query = (
            select(notifications)
            .where(c.borrower_id == borrower_id)
            .order_by(c.seq.desc())
            .limit(limit + 1)
        )
        if before is not None:
            query = query.where(c.seq < before)
        unread = (
            select(func.count())
            .select_from(notifications)
            .where(c.borrower_id == borrower_id, c.read_at.is_(None))
        )
        with self._engine.connect() as connection:
            rows = connection.execute(query).all()
            count = connection.execute(unread).scalar_one()
        page = rows[:limit]
        return NotificationPage(
            items=[_notification(r) for r in page],
            next_cursor=int(page[-1].seq) if len(rows) > limit else None,
            unread_count=int(count),
        )

    def mark_read(self, borrower_id: str, notification_id: str, at: datetime) -> bool:
        try:
            key = UUID(notification_id)
        except ValueError:
            return False
        c = notifications.c
        with self._engine.begin() as connection:
            found = connection.execute(
                select(c.read_at).where(c.id == key, c.borrower_id == borrower_id)
            ).one_or_none()
            if found is None:
                return False
            if found.read_at is None:
                connection.execute(update(notifications).where(c.id == key).values(read_at=at))
            return True

    def mark_all_read(self, borrower_id: str, at: datetime) -> int:
        c = notifications.c
        with self._engine.begin() as connection:
            result = connection.execute(
                update(notifications)
                .where(c.borrower_id == borrower_id, c.read_at.is_(None))
                .values(read_at=at)
            )
            return int(result.rowcount)


class _Devices:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def upsert(self, device: Device) -> None:
        values = {
            "token": device.token,
            "borrower_id": device.borrower_id,
            "platform": device.platform,
            "updated_at": device.updated_at,
        }
        statement = pg_insert(device_tokens).values(**values)
        statement = statement.on_conflict_do_update(
            index_elements=[device_tokens.c.token],
            set_={k: statement.excluded[k] for k in ("borrower_id", "platform", "updated_at")},
        )
        with self._engine.begin() as connection:
            connection.execute(statement)

    def remove(self, borrower_id: str, token: str) -> None:
        c = device_tokens.c
        with self._engine.begin() as connection:
            connection.execute(
                delete(device_tokens).where(c.token == token, c.borrower_id == borrower_id)
            )

    def forget(self, token: str) -> None:
        with self._engine.begin() as connection:
            connection.execute(delete(device_tokens).where(device_tokens.c.token == token))

    def for_borrower(self, borrower_id: str) -> list[Device]:
        c = device_tokens.c
        with self._engine.connect() as connection:
            rows = connection.execute(
                select(device_tokens).where(c.borrower_id == borrower_id).order_by(c.updated_at)
            ).all()
        return [
            Device(r.token, r.platform, r.borrower_id, r.updated_at.astimezone(UTC)) for r in rows
        ]


class _Preferences:
    """Stores the channel toggles; marketing consent is identity's (see `Notifier`)."""

    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def get(self, borrower_id: str) -> Preferences | None:
        with self._engine.connect() as connection:
            row = connection.execute(
                select(preferences).where(preferences.c.borrower_id == borrower_id)
            ).one_or_none()
        if row is None:
            return None
        return Preferences(push=row.push, sms=row.sms, email=row.email, marketing=False)

    def put(self, borrower_id: str, prefs: Preferences) -> None:
        statement = pg_insert(preferences).values(
            borrower_id=borrower_id, push=prefs.push, sms=prefs.sms, email=prefs.email
        )
        statement = statement.on_conflict_do_update(
            index_elements=[preferences.c.borrower_id],
            set_={
                "push": statement.excluded.push,
                "sms": statement.excluded.sms,
                "email": statement.excluded.email,
                "updated_at": func.now(),
            },
        )
        with self._engine.begin() as connection:
            connection.execute(statement)


class _Deliveries:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def claim(
        self,
        *,
        source_key: str,
        channel: str,
        borrower_id: str,
        kind: str,
        status: DeliveryStatus,
        detail: str,
        at: datetime,
    ) -> bool:
        statement = (
            pg_insert(deliveries)
            .values(
                source_key=source_key,
                channel=channel,
                borrower_id=borrower_id,
                kind=kind,
                status=status.value,
                detail=detail,
                sent_at=at,
            )
            .on_conflict_do_nothing()
            .returning(deliveries.c.id)
        )
        with self._engine.begin() as connection:
            return connection.execute(statement).first() is not None

    def finish(
        self, source_key: str, channel: str, status: DeliveryStatus, detail: str, at: datetime
    ) -> None:
        c = deliveries.c
        with self._engine.begin() as connection:
            connection.execute(
                update(deliveries)
                .where(c.source_key == source_key, c.channel == channel)
                .values(status=status.value, detail=detail, sent_at=at)
            )

    def page(
        self, borrower_id: str | None, before: int | None, limit: int, kind: str | None = None
    ) -> DeliveryPage:
        c = deliveries.c
        query = select(deliveries).order_by(c.id.desc()).limit(limit + 1)
        if borrower_id is not None:
            query = query.where(c.borrower_id == borrower_id)
        if kind is not None:
            query = query.where(c.kind == kind)
        if before is not None:
            query = query.where(c.id < before)
        with self._engine.connect() as connection:
            rows = connection.execute(query).all()
        page = rows[:limit]
        return DeliveryPage(
            items=[
                Delivery(
                    id=int(r.id),
                    source_key=r.source_key,
                    channel=r.channel,
                    borrower_id=r.borrower_id,
                    kind=r.kind,
                    status=DeliveryStatus(r.status),
                    detail=r.detail,
                    sent_at=r.sent_at.astimezone(UTC),
                )
                for r in page
            ],
            next_cursor=int(page[-1].id) if len(rows) > limit else None,
        )


class _Cursors:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def get(self, source: str) -> int:
        with self._engine.connect() as connection:
            value = connection.execute(
                select(relay_cursors.c.position).where(relay_cursors.c.source == source)
            ).scalar_one_or_none()
        return 0 if value is None else int(value)

    def put(self, source: str, position: int) -> None:
        statement = pg_insert(relay_cursors).values(source=source, position=position)
        statement = statement.on_conflict_do_update(
            index_elements=[relay_cursors.c.source],
            set_={"position": statement.excluded.position, "updated_at": func.now()},
        )
        with self._engine.begin() as connection:
            connection.execute(statement)
