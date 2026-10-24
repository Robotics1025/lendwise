import pytest

from lending.loan_products.application.service import LoanProductService
from lending.loan_products.infrastructure.in_memory import InMemoryLoanProductStore
from lending.shared.application.security import Actor, Role
from tests.support import FixedClock


@pytest.fixture
def store() -> InMemoryLoanProductStore:
    return InMemoryLoanProductStore()


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock()


@pytest.fixture
def service(store: InMemoryLoanProductStore, clock: FixedClock) -> LoanProductService:
    return LoanProductService(uow_factory=store.unit_of_work, clock=clock)


@pytest.fixture
def maker() -> Actor:
    return Actor("pm-maker", frozenset({Role.PRODUCT_MANAGER}))


@pytest.fixture
def checker() -> Actor:
    return Actor("pm-checker", frozenset({Role.PRODUCT_APPROVER}))


@pytest.fixture
def officer() -> Actor:
    return Actor("officer-1", frozenset({Role.LOAN_OFFICER}))


@pytest.fixture
def borrower() -> Actor:
    return Actor("borrower-1", frozenset({Role.BORROWER}))
