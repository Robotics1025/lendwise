"""PROD-001 service behaviour over the in-memory unit of work.

Rates, fees and bounds below are TEST FIXTURES, not approved lending policy.
"""

from collections.abc import Callable
from datetime import timedelta
from decimal import Decimal

import pytest

from lending.loan_products.application.commands import (
    DraftVersion,
    FeeInput,
    PublishVersion,
    RetireVersion,
    ReviseDraft,
    TermsInput,
)
from lending.loan_products.application.contracts import PublishedFee, PublishedTerms
from lending.loan_products.application.errors import (
    FeeAboveLimit,
    RateAboveCap,
    TermTooLong,
    TermTooShort,
)
from lending.loan_products.application.service import LoanProductService, to_terms
from lending.loan_products.domain.events import (
    LoanProductPublished,
    ProductDraftRevised,
    ProductVersionDrafted,
    ProductVersionRetired,
)
from lending.loan_products.domain.loan_product import LoanProduct, MakerCheckerViolation
from lending.loan_products.domain.terms import InvalidProduct
from lending.loan_products.infrastructure.in_memory import (
    InMemoryLoanProductStore,
    InMemoryUnitOfWork,
)
from lending.shared.application.errors import Conflict, IdempotencyConflict, NotFound
from lending.shared.application.security import Actor, Role
from lending.shared.domain.model import StateConflict
from lending.shared.domain.money import InvalidMoney
from tests.support import FixedClock

PRODUCT = "personal-loan"


def fixture_terms(**overrides: object) -> TermsInput:
    # Test fixture only; not an approved lending policy.
    fields: dict[str, object] = {
        "currency": "UGX",
        "min_amount": "100000",
        "max_amount": "5000000",
        "term_unit": "month",
        "allowed_terms": [1],
        "repayment_style": "monthly_instalments",
        "monthly_interest_rate": "1.5",
        "interest_basis": "reducing",
        "fees": (
            FeeInput(name="processing", kind="percentage", value="1.5"),
            FeeInput(name="insurance", kind="fixed", value="10000"),
        ),
    }
    fields.update(overrides)
    return TermsInput(**fields)  # type: ignore[arg-type]


def draft_cmd(key: str = "draft-1", product_id: str = PRODUCT, **terms: object) -> DraftVersion:
    return DraftVersion(idempotency_key=key, product_id=product_id, terms=fixture_terms(**terms))


def publish_cmd(
    version: int = 1, key: str = "pub-1", reference: str = "POL-2026-001"
) -> PublishVersion:
    return PublishVersion(
        idempotency_key=key, product_id=PRODUCT, version=version, approval_reference=reference
    )


def retire_cmd(version: int = 1, key: str = "ret-1", reason: str = "superseded") -> RetireVersion:
    return RetireVersion(idempotency_key=key, product_id=PRODUCT, version=version, reason=reason)


def events_of(store: InMemoryLoanProductStore, kind: type) -> list[object]:
    return [e for e in store.outbox if isinstance(e, kind)]


def publish_v1(service: LoanProductService, maker: Actor, checker: Actor) -> None:
    service.draft_version(maker, draft_cmd())
    service.publish_version(checker, publish_cmd())


# --- Drafting ------------------------------------------------------------------------------


def test_draft_creates_product_and_outbox_event_together(
    service: LoanProductService, store: InMemoryLoanProductStore, maker: Actor
) -> None:
    view = service.draft_version(maker, draft_cmd())

    assert (view.product_id, view.version, view.status) == (PRODUCT, 1, "draft")
    assert view.terms.monthly_interest_rate == "1.5000"
    assert view.terms.annual_interest_rate == "18.0000"
    assert view.terms.interest_basis == "reducing"
    assert view.terms.min_amount == "100000"
    assert view.drafted_by == "pm-maker"
    assert PRODUCT in store.products
    [event] = events_of(store, ProductVersionDrafted)
    assert isinstance(event, ProductVersionDrafted) and event.version == 1


def test_draft_on_published_product_creates_next_version(
    service: LoanProductService, maker: Actor, checker: Actor
) -> None:
    publish_v1(service, maker, checker)

    view = service.draft_version(maker, draft_cmd(key="draft-2", monthly_interest_rate="17"))

    assert (view.version, view.status) == (2, "draft")
    assert [v.status for v in service.get_product(maker, PRODUCT).versions] == [
        "published",
        "draft",
    ]


def test_second_draft_while_one_is_open_conflicts(
    service: LoanProductService, maker: Actor
) -> None:
    service.draft_version(maker, draft_cmd())
    with pytest.raises(StateConflict):
        service.draft_version(maker, draft_cmd(key="draft-2"))


def test_revise_draft_updates_terms_and_emits_event(
    service: LoanProductService, store: InMemoryLoanProductStore, maker: Actor
) -> None:
    service.draft_version(maker, draft_cmd())

    view = service.revise_draft(
        maker,
        ReviseDraft(
            idempotency_key="rev-1",
            product_id=PRODUCT,
            version=1,
            terms=fixture_terms(monthly_interest_rate="20.25"),
        ),
    )

    assert view.terms.monthly_interest_rate == "20.2500"
    assert len(events_of(store, ProductDraftRevised)) == 1


def test_published_version_cannot_be_revised(
    service: LoanProductService, maker: Actor, checker: Actor
) -> None:
    publish_v1(service, maker, checker)
    with pytest.raises(StateConflict):
        service.revise_draft(
            maker,
            ReviseDraft(
                idempotency_key="rev-1", product_id=PRODUCT, version=1, terms=fixture_terms()
            ),
        )


@pytest.mark.parametrize(
    ("overrides", "error"),
    [
        ({"monthly_interest_rate": "abc"}, InvalidProduct),
        ({"monthly_interest_rate": "18.12345"}, InvalidProduct),
        ({"monthly_interest_rate": "101"}, InvalidProduct),
        ({"interest_basis": "balloon"}, InvalidProduct),
        ({"interest_basis": ""}, InvalidProduct),
        ({"min_amount": "100000.5"}, InvalidMoney),
        ({"allowed_terms": (0, 1)}, InvalidProduct),
        ({"term_unit": "week"}, InvalidProduct),
        ({"repayment_style": "weekly"}, InvalidProduct),
        ({"fees": (FeeInput(name="x", kind="bonus", value="1"),)}, InvalidProduct),
    ],
)
def test_invalid_draft_stores_nothing(
    service: LoanProductService,
    store: InMemoryLoanProductStore,
    maker: Actor,
    overrides: dict[str, object],
    error: type[Exception],
) -> None:
    with pytest.raises(error):
        service.draft_version(maker, draft_cmd(**overrides))
    assert store.products == {}
    assert store.outbox == []
    assert store.idempotency == {}


# --- Publishing (maker-checker) ------------------------------------------------------------


def test_publish_records_approver_reference_and_timestamp(
    service: LoanProductService,
    store: InMemoryLoanProductStore,
    clock: FixedClock,
    maker: Actor,
    checker: Actor,
) -> None:
    service.draft_version(maker, draft_cmd())
    clock.current += timedelta(hours=2)

    view = service.publish_version(checker, publish_cmd())

    assert view.status == "published" and view.open_for_applications
    assert view.approval is not None
    assert view.approval.approver_id == "pm-checker"
    assert view.approval.reference == "POL-2026-001"
    assert view.approval.approved_at == clock.current.isoformat()
    [event] = events_of(store, LoanProductPublished)
    assert isinstance(event, LoanProductPublished) and event.approver_id == "pm-checker"


def test_drafter_cannot_publish_own_draft(
    service: LoanProductService, store: InMemoryLoanProductStore, maker: Actor
) -> None:
    service.draft_version(maker, draft_cmd())
    with pytest.raises(MakerCheckerViolation):
        service.publish_version(
            Actor(maker.id, frozenset({Role.PRODUCT_MANAGER, Role.PRODUCT_APPROVER})), publish_cmd()
        )
    assert events_of(store, LoanProductPublished) == []
    assert store.products[PRODUCT].versions[0].status == "draft"


def test_editor_of_draft_cannot_publish_it(
    service: LoanProductService, maker: Actor, checker: Actor
) -> None:
    editor = Actor("pm-checker", frozenset({Role.PRODUCT_MANAGER, Role.PRODUCT_APPROVER}))
    service.draft_version(maker, draft_cmd())
    service.revise_draft(
        editor,
        ReviseDraft(idempotency_key="rev-1", product_id=PRODUCT, version=1, terms=fixture_terms()),
    )
    with pytest.raises(MakerCheckerViolation):
        service.publish_version(checker, publish_cmd())


def test_publish_requires_approval_reference(
    service: LoanProductService, maker: Actor, checker: Actor
) -> None:
    service.draft_version(maker, draft_cmd())
    with pytest.raises(InvalidProduct, match="approval reference"):
        service.publish_version(checker, publish_cmd(reference=" "))


def test_publishing_v2_closes_v1_for_applications(
    service: LoanProductService,
    store: InMemoryLoanProductStore,
    maker: Actor,
    checker: Actor,
) -> None:
    publish_v1(service, maker, checker)
    service.draft_version(maker, draft_cmd(key="draft-2", monthly_interest_rate="2.75"))

    service.publish_version(checker, publish_cmd(version=2, key="pub-2", reference="POL-2"))

    v1, v2 = service.get_terms(PRODUCT, 1), service.get_terms(PRODUCT, 2)
    assert (v1.status, v1.open_for_applications) == ("published", False)
    assert (v2.status, v2.open_for_applications) == ("published", True)
    assert v1.monthly_interest_rate == "1.5000" and v2.monthly_interest_rate == "2.7500"
    [_, second] = events_of(store, LoanProductPublished)
    assert isinstance(second, LoanProductPublished) and second.superseded_version == 1


def test_publish_unknown_version_or_product_is_not_found(
    service: LoanProductService, maker: Actor, checker: Actor
) -> None:
    service.draft_version(maker, draft_cmd())
    with pytest.raises(NotFound):
        service.publish_version(checker, publish_cmd(version=5))
    with pytest.raises(NotFound):
        service.publish_version(
            checker,
            PublishVersion(
                idempotency_key="pub-x", product_id="nope", version=1, approval_reference="P"
            ),
        )


# --- Retirement ----------------------------------------------------------------------------


def test_retire_closes_version_and_records_actor(
    service: LoanProductService,
    store: InMemoryLoanProductStore,
    maker: Actor,
    checker: Actor,
) -> None:
    publish_v1(service, maker, checker)

    view = service.retire_version(checker, retire_cmd())

    assert (view.status, view.open_for_applications) == ("retired", False)
    assert view.retirement is not None and view.retirement.actor_id == "pm-checker"
    assert view.retirement.reason == "superseded"
    assert service.get_terms(PRODUCT, 1).status == "retired"
    assert len(events_of(store, ProductVersionRetired)) == 1


def test_draft_cannot_be_retired(service: LoanProductService, maker: Actor, checker: Actor) -> None:
    service.draft_version(maker, draft_cmd())
    with pytest.raises(StateConflict):
        service.retire_version(checker, retire_cmd())


def test_author_cannot_retire_their_own_version(service: LoanProductService, maker: Actor) -> None:
    dual = Actor("pm-maker", frozenset({Role.PRODUCT_MANAGER, Role.PRODUCT_APPROVER}))
    publish_v1(service, maker, Actor("pm-checker", frozenset({Role.PRODUCT_APPROVER})))
    with pytest.raises(MakerCheckerViolation):
        service.retire_version(dual, retire_cmd())


# --- Published terms contract --------------------------------------------------------------


def test_get_terms_returns_primitive_contract(
    service: LoanProductService, clock: FixedClock, maker: Actor, checker: Actor
) -> None:
    publish_v1(service, maker, checker)

    terms = service.get_terms(PRODUCT, 1)

    assert terms == PublishedTerms(
        product_id=PRODUCT,
        version=1,
        status="published",
        open_for_applications=True,
        currency="UGX",
        min_amount="100000",
        max_amount="5000000",
        term_unit="month",
        allowed_terms=(1,),
        repayment_style="monthly_instalments",
        monthly_interest_rate="1.5000",
        annual_interest_rate="18.0000",
        interest_basis="reducing",
        fees=(
            PublishedFee(name="processing", kind="percentage", value="1.5000"),
            PublishedFee(name="insurance", kind="fixed", value="10000"),
        ),
        approval_reference="POL-2026-001",
        published_at=clock.current.isoformat(),
    )


def test_get_terms_hides_drafts_and_unknown_versions(
    service: LoanProductService, maker: Actor
) -> None:
    service.draft_version(maker, draft_cmd())
    for product_id, version in ((PRODUCT, 1), (PRODUCT, 2), ("nope", 1)):
        with pytest.raises(NotFound):
            service.get_terms(product_id, version)


# --- Idempotency ---------------------------------------------------------------------------


def test_draft_replay_with_same_key_returns_same_version_without_new_event(
    service: LoanProductService, store: InMemoryLoanProductStore, maker: Actor
) -> None:
    first = service.draft_version(maker, draft_cmd())
    second = service.draft_version(maker, draft_cmd())

    assert first == second
    assert len(store.products[PRODUCT].versions) == 1
    assert len(events_of(store, ProductVersionDrafted)) == 1


def test_publish_replay_with_same_key_is_idempotent(
    service: LoanProductService,
    store: InMemoryLoanProductStore,
    maker: Actor,
    checker: Actor,
) -> None:
    service.draft_version(maker, draft_cmd())
    first = service.publish_version(checker, publish_cmd())
    second = service.publish_version(checker, publish_cmd())

    assert first == second
    assert len(events_of(store, LoanProductPublished)) == 1


def test_retire_replay_with_same_key_is_idempotent(
    service: LoanProductService,
    store: InMemoryLoanProductStore,
    maker: Actor,
    checker: Actor,
) -> None:
    publish_v1(service, maker, checker)
    assert service.retire_version(checker, retire_cmd()) == service.retire_version(
        checker, retire_cmd()
    )
    assert len(events_of(store, ProductVersionRetired)) == 1


def test_draft_key_reuse_with_different_terms_conflicts(
    service: LoanProductService, store: InMemoryLoanProductStore, maker: Actor
) -> None:
    service.draft_version(maker, draft_cmd())
    with pytest.raises(IdempotencyConflict):
        service.draft_version(maker, draft_cmd(monthly_interest_rate="19"))
    assert len(store.outbox) == 1


def test_publish_key_reuse_with_different_reference_conflicts(
    service: LoanProductService, maker: Actor, checker: Actor
) -> None:
    service.draft_version(maker, draft_cmd())
    service.publish_version(checker, publish_cmd())
    with pytest.raises(IdempotencyConflict):
        service.publish_version(checker, publish_cmd(reference="POL-OTHER"))


def test_idempotency_keys_are_scoped_per_actor(
    service: LoanProductService, store: InMemoryLoanProductStore, maker: Actor, checker: Actor
) -> None:
    other_maker = Actor("pm-other", frozenset({Role.PRODUCT_MANAGER}))
    service.draft_version(maker, draft_cmd(key="same"))
    service.draft_version(other_maker, draft_cmd(key="same", product_id="business-loan"))
    assert set(store.products) == {PRODUCT, "business-loan"}


def test_replay_returns_the_original_response_even_after_later_changes(
    service: LoanProductService, maker: Actor, checker: Actor
) -> None:
    service.draft_version(maker, draft_cmd())
    original = service.publish_version(checker, publish_cmd())
    service.draft_version(maker, draft_cmd(key="draft-2"))
    service.publish_version(checker, publish_cmd(version=2, key="pub-2", reference="POL-2"))

    replayed = service.publish_version(checker, publish_cmd())

    assert replayed == original and replayed.open_for_applications


class _RacingUnitOfWork(InMemoryUnitOfWork):
    """Lets a competing request commit between this unit of work's checks and its commit."""

    def __init__(self, store: InMemoryLoanProductStore, competitor: Callable[[], object]) -> None:
        super().__init__(store)
        self._competitor: Callable[[], object] | None = competitor

    def commit(self) -> None:
        competitor, self._competitor = self._competitor, None
        if competitor is not None:
            competitor()
        super().commit()


def test_concurrent_requests_with_same_key_resolve_to_one_result(
    store: InMemoryLoanProductStore, clock: FixedClock, maker: Actor
) -> None:
    plain = LoanProductService(uow_factory=store.unit_of_work, clock=clock)
    first_call = True

    def factory() -> InMemoryUnitOfWork:
        nonlocal first_call
        if first_call:
            first_call = False
            return _RacingUnitOfWork(store, lambda: plain.draft_version(maker, draft_cmd()))
        return store.unit_of_work()

    racing = LoanProductService(uow_factory=factory, clock=clock)

    view = racing.draft_version(maker, draft_cmd())

    assert view == plain.draft_version(maker, draft_cmd())
    assert len(store.products[PRODUCT].versions) == 1
    assert len(events_of(store, ProductVersionDrafted)) == 1


# --- Concurrency and atomicity -------------------------------------------------------------


def test_concurrent_publishes_cannot_both_commit(
    service: LoanProductService,
    store: InMemoryLoanProductStore,
    clock: FixedClock,
    maker: Actor,
) -> None:
    service.draft_version(maker, draft_cmd())

    with store.unit_of_work() as first, store.unit_of_work() as second:
        a = first.products.get(PRODUCT)
        b = second.products.get(PRODUCT)
        assert a is not None and b is not None
        a.publish(1, approver_id="checker-1", approval_reference="P-1", published_at=clock.now())
        b.publish(1, approver_id="checker-2", approval_reference="P-2", published_at=clock.now())
        for uow, product in ((first, a), (second, b)):
            uow.products.update(product)
            uow.outbox.append(product.pull_events())

        first.commit()
        with pytest.raises(Conflict):
            second.commit()

    assert len(events_of(store, LoanProductPublished)) == 1
    approval = store.products[PRODUCT].versions[0].approval
    assert approval is not None and approval.approver_id == "checker-1"


def test_concurrent_creation_of_same_product_cannot_both_commit(
    store: InMemoryLoanProductStore, clock: FixedClock
) -> None:
    with store.unit_of_work() as first, store.unit_of_work() as second:
        for uow, actor_id in ((first, "pm-1"), (second, "pm-2")):
            product = LoanProduct.create(
                id=PRODUCT,
                terms=to_terms(fixture_terms()),
                drafted_by=actor_id,
                drafted_at=clock.now(),
            )
            uow.products.add(product)
            uow.outbox.append(product.pull_events())
        first.commit()
        with pytest.raises(Conflict):
            second.commit()

    assert store.products[PRODUCT].versions[0].drafted_by == "pm-1"
    assert len(store.outbox) == 1


def test_uncommitted_unit_of_work_leaves_no_trace(
    service: LoanProductService,
    store: InMemoryLoanProductStore,
    clock: FixedClock,
    maker: Actor,
) -> None:
    service.draft_version(maker, draft_cmd())
    outbox_before = list(store.outbox)

    with store.unit_of_work() as uow:
        product = uow.products.get(PRODUCT)
        assert product is not None
        product.publish(
            1, approver_id="checker-1", approval_reference="P", published_at=clock.now()
        )
        uow.products.update(product)
        uow.outbox.append(product.pull_events())
        # no commit

    assert store.products[PRODUCT].versions[0].status == "draft"
    assert store.outbox == outbox_before


def test_reads_do_not_leak_mutable_aggregate_state(
    store: InMemoryLoanProductStore, service: LoanProductService, maker: Actor, clock: FixedClock
) -> None:
    service.draft_version(maker, draft_cmd())
    with store.unit_of_work() as uow:
        product = uow.products.get(PRODUCT)
        assert product is not None
        product.publish(
            1, approver_id="checker-1", approval_reference="P", published_at=clock.now()
        )
    assert store.products[PRODUCT].versions[0].status == "draft"


# --- Interest cap (ADR 0007) ---------------------------------------------------------------


def test_publishing_above_the_cap_is_refused_and_stores_nothing(
    service: LoanProductService, store: InMemoryLoanProductStore, maker: Actor, checker: Actor
) -> None:
    service.draft_version(maker, draft_cmd(monthly_interest_rate="2.8001"))
    outbox_before = len(store.outbox)

    with pytest.raises(RateAboveCap) as raised:
        service.publish_version(checker, publish_cmd())

    assert raised.value.extra() == {"cap": "2.8"}
    assert service.get_product(maker, PRODUCT).versions[0].status == "draft"
    assert len(store.outbox) == outbox_before


def test_publishing_exactly_at_the_cap_is_allowed(
    service: LoanProductService, maker: Actor, checker: Actor
) -> None:
    service.draft_version(maker, draft_cmd(monthly_interest_rate="2.8"))
    assert service.publish_version(checker, publish_cmd()).status == "published"


def test_cap_is_configurable(store: InMemoryLoanProductStore, maker: Actor, checker: Actor) -> None:
    strict = LoanProductService(
        uow_factory=store.unit_of_work, clock=FixedClock(), interest_cap_monthly=Decimal("1")
    )
    strict.draft_version(maker, draft_cmd(monthly_interest_rate="1.5"))
    with pytest.raises(RateAboveCap, match="cap of 1%"):
        strict.publish_version(checker, publish_cmd())


def test_drafts_above_the_cap_may_be_saved_but_not_published(
    service: LoanProductService, maker: Actor
) -> None:
    assert service.draft_version(maker, draft_cmd(monthly_interest_rate="5")).status == "draft"


def test_day_product_draft_round_trips_through_the_published_contract(
    service: LoanProductService, maker: Actor, checker: Actor
) -> None:
    service.draft_version(
        maker,
        draft_cmd(
            term_unit="day",
            allowed_terms=(7, 14, 21, 30),
            repayment_style="weekly_instalments",
            interest_basis="flat",
            min_amount="50000",
            max_amount="2000000",
            fees=(),
        ),
    )
    service.publish_version(checker, publish_cmd())

    terms = service.get_terms(PRODUCT, 1)
    assert (terms.term_unit, terms.allowed_terms, terms.repayment_style) == (
        "day",
        (7, 14, 21, 30),
        "weekly_instalments",
    )
    [published] = service.list_published()
    assert published.allowed_terms == (7, 14, 21, 30) and published.term_unit == "day"


# --- Fee limits ----------------------------------------------------------------------------


def test_a_draft_with_a_fixed_fee_as_large_as_the_smallest_loan_is_refused(
    service: LoanProductService, store: InMemoryLoanProductStore, maker: Actor
) -> None:
    with pytest.raises(FeeAboveLimit, match="less than the smallest loan amount") as raised:
        service.draft_version(
            maker, draft_cmd(fees=(FeeInput(name="insurance", kind="fixed", value="100000"),))
        )
    assert raised.value.status_code == 422
    assert PRODUCT not in store.products


def test_a_revision_with_a_percentage_fee_above_the_limit_is_refused(
    service: LoanProductService, maker: Actor
) -> None:
    service.draft_version(maker, draft_cmd())
    with pytest.raises(FeeAboveLimit, match="30"):
        service.revise_draft(
            maker,
            ReviseDraft(
                idempotency_key="rev-fee",
                product_id=PRODUCT,
                version=1,
                terms=fixture_terms(
                    fees=(FeeInput(name="processing", kind="percentage", value="31"),)
                ),
            ),
        )


def test_publish_rechecks_fees_on_a_draft_saved_before_the_limit(
    service: LoanProductService, store: InMemoryLoanProductStore, maker: Actor, checker: Actor
) -> None:
    from dataclasses import replace as replace_terms

    from lending.loan_products.domain.terms import Fee, FeeKind
    from lending.shared.domain.money import Money

    service.draft_version(maker, draft_cmd())
    # A draft stored before the fee limit existed, with a fee bigger than the smallest loan.
    product = store.products[PRODUCT]
    version = product.versions[0]
    product._versions[0] = replace_terms(
        version,
        terms=replace_terms(
            version.terms,
            fees=(Fee(name="insurance", kind=FeeKind.FIXED, value=Money.of("200000", "UGX")),),
        ),
    )
    with pytest.raises(FeeAboveLimit):
        service.publish_version(checker, publish_cmd())
    assert service.get_product(maker, PRODUCT).versions[0].status == "draft"


# --- Terms of 7 to 30 days, at most a month (ADR 0027) --------------------------------------


def test_a_draft_with_a_term_shorter_than_7_days_is_refused(
    service: LoanProductService, store: InMemoryLoanProductStore, maker: Actor
) -> None:
    with pytest.raises(TermTooShort, match="at least 7") as raised:
        service.draft_version(
            maker,
            draft_cmd(
                term_unit="day",
                allowed_terms=(3, 14),
                repayment_style="single",
                interest_basis="flat",
                fees=(),
            ),
        )
    assert raised.value.status_code == 422
    assert raised.value.error_code == "term_too_short"
    assert raised.value.extra() == {"minimum": 7, "term_unit": "day"}
    assert PRODUCT not in store.products


def test_a_draft_longer_than_a_month_is_refused(
    service: LoanProductService, store: InMemoryLoanProductStore, maker: Actor
) -> None:
    with pytest.raises(TermTooLong, match="longer than a month") as raised:
        service.draft_version(
            maker,
            draft_cmd(
                term_unit="day",
                allowed_terms=(14, 61),
                repayment_style="weekly_instalments",
                interest_basis="flat",
                fees=(),
            ),
        )
    assert raised.value.error_code == "term_too_long"
    assert raised.value.extra() == {"maximum": 30, "term_unit": "day"}
    assert PRODUCT not in store.products


def test_a_revision_with_a_two_month_term_is_refused(
    service: LoanProductService, maker: Actor
) -> None:
    service.draft_version(maker, draft_cmd())
    with pytest.raises(TermTooLong, match="at most 1"):
        service.revise_draft(
            maker,
            ReviseDraft(
                idempotency_key="rev-term",
                product_id=PRODUCT,
                version=1,
                terms=fixture_terms(allowed_terms=(1, 2)),
            ),
        )


def test_publish_rechecks_terms_on_a_draft_saved_before_the_rule(
    service: LoanProductService, store: InMemoryLoanProductStore, maker: Actor, checker: Actor
) -> None:
    from dataclasses import replace as replace_terms

    service.draft_version(maker, draft_cmd())
    # A draft stored before ADR 0027, with terms of up to 3 months.
    product = store.products[PRODUCT]
    version = product.versions[0]
    product._versions[0] = replace_terms(
        version, terms=replace_terms(version.terms, allowed_terms=(1, 3))
    )
    with pytest.raises(TermTooLong):
        service.publish_version(checker, publish_cmd())
    assert service.get_product(maker, PRODUCT).versions[0].status == "draft"
