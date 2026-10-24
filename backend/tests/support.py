from datetime import UTC, datetime

SUBMITTED_AT = datetime(2026, 10, 1, 9, 0, tzinfo=UTC)


class FixedClock:
    def __init__(self, now: datetime = SUBMITTED_AT) -> None:
        self.current = now

    def now(self) -> datetime:
        return self.current
