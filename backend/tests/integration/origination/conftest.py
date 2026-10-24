import pytest

from lending.origination.application.service import OriginationService
from lending.origination.domain.loan_application import ProductTerms
from lending.origination.infrastructure.in_memory import (
    InMemoryOriginationStore,
    InMemoryProductCatalog,
)
from lending.shared.application.security import Actor, Role
from tests.support import FixedClock, make_origination_service


@pytest.fixture
def store() -> InMemoryOriginationStore:
    return InMemoryOriginationStore()


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock()


@pytest.fixture
def service(
    store: InMemoryOriginationStore, clock: FixedClock, personal_loan_v1: ProductTerms
) -> OriginationService:
    return make_origination_service(
        uow_factory=store.unit_of_work,
        catalog=InMemoryProductCatalog([personal_loan_v1]),
        clock=clock,
    )


@pytest.fixture
def borrower() -> Actor:
    return Actor("borrower-1", frozenset({Role.BORROWER}))


@pytest.fixture
def other_borrower() -> Actor:
    return Actor("borrower-2", frozenset({Role.BORROWER}))


@pytest.fixture
def officer() -> Actor:
    return Actor("officer-1", frozenset({Role.LOAN_OFFICER}))
