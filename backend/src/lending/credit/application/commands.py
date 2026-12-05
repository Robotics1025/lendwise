"""Commands accepted by the credit application service. Amounts are decimal strings."""

from __future__ import annotations

from dataclasses import asdict, dataclass

from lending.shared.application.ports import fingerprint


class _Fingerprinted:
    __slots__ = ()

    def fingerprint(self) -> str:
        fields = asdict(self)  # type: ignore[call-overload]
        del fields["idempotency_key"]
        return fingerprint(fields)


@dataclass(frozen=True, slots=True)
class LevelInput:
    level: int
    limit: str
    monthly_interest_rate: str | None = None  # percent, e.g. "2.5"
    fee_percent: str | None = None  # percent of the amount borrowed
    late_fee_percent: str | None = None  # percent of a missed weekly payment (ADR 0033)


@dataclass(frozen=True, slots=True)
class PolicyTermsInput:
    levels: tuple[LevelInput, ...]
    start_level: int
    default_after_days: int
    min_amount: str | None = None


@dataclass(frozen=True, slots=True)
class DraftPolicy(_Fingerprinted):
    idempotency_key: str
    terms: PolicyTermsInput


@dataclass(frozen=True, slots=True)
class RevisePolicy(_Fingerprinted):
    idempotency_key: str
    version: int
    terms: PolicyTermsInput


@dataclass(frozen=True, slots=True)
class PublishPolicy(_Fingerprinted):
    idempotency_key: str
    version: int


@dataclass(frozen=True, slots=True)
class AdjustLimit(_Fingerprinted):
    idempotency_key: str
    borrower_id: str
    limit: str
    reason: str
