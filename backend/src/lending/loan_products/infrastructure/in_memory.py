"""In-memory adapters for tests and local development.

They keep the same guarantees a PostgreSQL adapter must keep (ADR 0003): a unit of work commits
product changes, outbox entries and idempotency records atomically, and rejects stale writes.
"""

from __future__ import annotations

import threading
from collections.abc import Sequence
from copy import deepcopy
from types import TracebackType
from typing import Self

from lending.loan_products.domain.loan_product import LoanProduct
from lending.shared.application.errors import Conflict
from lending.shared.application.ports import IdempotencyRecord
from lending.shared.domain.model import DomainEvent


class InMemoryLoanProductStore:
    def __init__(self) -> None:
        self.products: dict[str, LoanProduct] = {}
        self.outbox: list[DomainEvent] = []
        self.idempotency: dict[tuple[str, str], IdempotencyRecord] = {}
        self.lock = threading.Lock()

    def unit_of_work(self) -> InMemoryUnitOfWork:
        return InMemoryUnitOfWork(self)


class _StagedProducts:
    def __init__(self, store: InMemoryLoanProductStore) -> None:
        self._store = store
        # product id -> (product, version it was read at; None for a new product)
        self.staged: dict[str, tuple[LoanProduct, int | None]] = {}

    def get(self, product_id: str) -> LoanProduct | None:
        if product_id in self.staged:
            return self.staged[product_id][0]
        with self._store.lock:
            stored = self._store.products.get(product_id)
            return deepcopy(stored) if stored is not None else None

    def list_all(self) -> list[LoanProduct]:
        with self._store.lock:
            ids = sorted(self._store.products)
        found = (self.get(product_id) for product_id in ids)
        return [product for product in found if product is not None]

    def add(self, product: LoanProduct) -> None:
        if product.id in self.staged:
            raise Conflict(f"product {product.id} already staged")
        self.staged[product.id] = (product, None)

    def update(self, product: LoanProduct) -> None:
        expected = self.staged.get(product.id, (product, product.version))[1]
        self.staged[product.id] = (product, expected)


class _StagedIdempotency:
    def __init__(self, store: InMemoryLoanProductStore) -> None:
        self._store = store
        self.staged: dict[tuple[str, str], IdempotencyRecord] = {}

    def get(self, scope: str, key: str) -> IdempotencyRecord | None:
        if (scope, key) in self.staged:
            return self.staged[(scope, key)]
        with self._store.lock:
            return self._store.idempotency.get((scope, key))

    def put(self, scope: str, key: str, record: IdempotencyRecord) -> None:
        self.staged[(scope, key)] = record


class _StagedOutbox:
    def __init__(self) -> None:
        self.staged: list[DomainEvent] = []

    def append(self, events: Sequence[DomainEvent]) -> None:
        self.staged.extend(events)


class InMemoryUnitOfWork:
    def __init__(self, store: InMemoryLoanProductStore) -> None:
        self._store = store
        self.products = _StagedProducts(store)
        self.idempotency = _StagedIdempotency(store)
        self.outbox = _StagedOutbox()

    def __enter__(self) -> Self:
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None:
        self._discard()

    def commit(self) -> None:
        store = self._store
        with store.lock:
            for product_id, (_, expected) in self.products.staged.items():
                current = store.products.get(product_id)
                if expected is None and current is not None:
                    raise Conflict(f"product {product_id} already exists")
                if expected is not None and (current is None or current.version != expected):
                    raise Conflict(f"product {product_id} was modified concurrently")
            for scope_key in self.idempotency.staged:
                if scope_key in store.idempotency:
                    raise Conflict("idempotency key was claimed by a concurrent request")

            for product_id, (product, _) in self.products.staged.items():
                product.version += 1
                store.products[product_id] = deepcopy(product)
            store.idempotency.update(self.idempotency.staged)
            store.outbox.extend(self.outbox.staged)
        self._discard()

    def _discard(self) -> None:
        self.products.staged.clear()
        self.idempotency.staged.clear()
        self.outbox.staged.clear()
