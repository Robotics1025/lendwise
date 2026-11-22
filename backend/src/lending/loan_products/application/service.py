"""Use cases for drafting, publishing, retiring and reading versioned loan products."""

from __future__ import annotations

from collections.abc import Callable
from decimal import Decimal, InvalidOperation

from lending.loan_products.application.commands import (
    DraftVersion,
    FeeInput,
    PublishVersion,
    RetireVersion,
    ReviseDraft,
    TermsInput,
)
from lending.loan_products.application.contracts import PublishedTerms
from lending.loan_products.application.errors import (
    DEFAULT_INTEREST_CAP_MONTHLY,
    FeeAboveLimit,
    RateAboveCap,
    TermTooLong,
    TermTooShort,
)
from lending.loan_products.application.ports import UnitOfWork
from lending.loan_products.application.views import (
    ProductView,
    PublishedProductView,
    VersionView,
)
from lending.loan_products.domain.loan_product import LoanProduct, ProductVersion, VersionStatus
from lending.loan_products.domain.terms import (
    MAX_TERM_BY_UNIT,
    MIN_TERM_BY_UNIT,
    Fee,
    FeeKind,
    InterestBasis,
    InvalidProduct,
    RepaymentStyle,
    TermUnit,
    VersionTerms,
    fee_problem,
    term_problem,
)
from lending.shared.application.errors import (
    Conflict,
    IdempotencyConflict,
    NotFound,
    PermissionDenied,
)
from lending.shared.application.ports import Clock, IdempotencyRecord
from lending.shared.application.security import Actor, Role, require_role
from lending.shared.domain.money import Money

_STAFF_READER_ROLES = (
    Role.PRODUCT_MANAGER,
    Role.PRODUCT_APPROVER,
    Role.LOAN_OFFICER,
    Role.CREDIT_MANAGER,
    Role.AUDITOR,
)
_READER_ROLES = (*_STAFF_READER_ROLES, Role.BORROWER)

_Command = DraftVersion | ReviseDraft | PublishVersion | RetireVersion


class LoanProductService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        clock: Clock,
        interest_cap_monthly: Decimal = DEFAULT_INTEREST_CAP_MONTHLY,
    ) -> None:
        if not interest_cap_monthly.is_finite() or interest_cap_monthly < 0:
            raise ValueError("the monthly interest cap must be a non-negative percentage")
        self._uow_factory = uow_factory
        self._clock = clock
        self._interest_cap = interest_cap_monthly

    # --- Commands (PRODUCT_MANAGER only) -------------------------------------------------

    def draft_version(self, actor: Actor, command: DraftVersion) -> VersionView:
        """Draft version 1 of a new product, or version latest + 1 of an existing one."""
        require_role(actor, Role.PRODUCT_MANAGER)

        def attempt(uow: UnitOfWork) -> tuple[LoanProduct, ProductVersion]:
            terms = to_terms(command.terms)
            _check_limits(terms)
            now = self._clock.now()
            product = uow.products.get(command.product_id)
            if product is None:
                product = LoanProduct.create(
                    id=command.product_id, terms=terms, drafted_by=actor.id, drafted_at=now
                )
                uow.products.add(product)
                return product, product.versions[0]
            drafted = product.draft_next(terms=terms, drafted_by=actor.id, drafted_at=now)
            uow.products.update(product)
            return product, drafted

        return self._run_idempotent(f"loan_products.draft:{actor.id}", command, attempt)

    def revise_draft(self, actor: Actor, command: ReviseDraft) -> VersionView:
        require_role(actor, Role.PRODUCT_MANAGER)

        def attempt(uow: UnitOfWork) -> tuple[LoanProduct, ProductVersion]:
            terms = to_terms(command.terms)
            _check_limits(terms)
            product = self._load(uow, command.product_id, command.version)
            revised = product.revise_draft(
                command.version, terms=terms, edited_by=actor.id, edited_at=self._clock.now()
            )
            uow.products.update(product)
            return product, revised

        return self._run_idempotent(f"loan_products.revise:{actor.id}", command, attempt)

    def publish_version(self, actor: Actor, command: PublishVersion) -> VersionView:
        """Maker-checker: the approver must not have drafted or edited the version.

        A monthly rate above the interest cap (`INTEREST_CAP_MONTHLY`) is never published.
        """
        require_role(actor, Role.PRODUCT_APPROVER)

        def attempt(uow: UnitOfWork) -> tuple[LoanProduct, ProductVersion]:
            product = self._load(uow, command.product_id, command.version)
            candidate = product.find(command.version)
            if candidate is not None and candidate.status is VersionStatus.DRAFT:
                _check_limits(candidate.terms)
            if (
                candidate is not None
                and candidate.status is VersionStatus.DRAFT
                and candidate.terms.monthly_interest_rate > self._interest_cap
            ):
                raise RateAboveCap(
                    f"monthly interest rate {candidate.terms.monthly_interest_rate:f}% is above "
                    f"the cap of {self._interest_cap:f}%",
                    cap=self._interest_cap,
                )
            published = product.publish(
                command.version,
                approver_id=actor.id,
                approval_reference=command.approval_reference,
                published_at=self._clock.now(),
            )
            uow.products.update(product)
            return product, published

        return self._run_idempotent(f"loan_products.publish:{actor.id}", command, attempt)

    def retire_version(self, actor: Actor, command: RetireVersion) -> VersionView:
        require_role(actor, Role.PRODUCT_APPROVER)

        def attempt(uow: UnitOfWork) -> tuple[LoanProduct, ProductVersion]:
            product = self._load(uow, command.product_id, command.version)
            retired = product.retire(
                command.version,
                actor_id=actor.id,
                reason=command.reason,
                retired_at=self._clock.now(),
            )
            uow.products.update(product)
            return product, retired

        return self._run_idempotent(f"loan_products.retire:{actor.id}", command, attempt)

    # --- Queries -------------------------------------------------------------------------

    def get_product(self, actor: Actor, product_id: str) -> ProductView:
        """Product managers see every version; officers and borrowers never see drafts."""
        if not any(actor.has(role) for role in _READER_ROLES):
            raise PermissionDenied("not allowed to view loan products")
        with self._uow_factory() as uow:
            product = uow.products.get(product_id)
        if product is None:
            raise NotFound(f"product {product_id} not found")
        versions = product.versions
        if not (actor.has(Role.PRODUCT_MANAGER) or actor.has(Role.PRODUCT_APPROVER)):
            versions = tuple(v for v in versions if v.status is not VersionStatus.DRAFT)
            if not versions:
                # Same answer as a missing product, so unpublished products cannot be probed.
                raise NotFound(f"product {product_id} not found")
        return ProductView.of(product.id, versions)

    def list_products(self, actor: Actor) -> list[ProductView]:
        if not any(actor.has(r) for r in _STAFF_READER_ROLES):
            raise PermissionDenied("not allowed to list loan products")
        with self._uow_factory() as uow:
            ids = [p.id for p in uow.products.list_all()]
        result: list[ProductView] = []
        for product_id in ids:
            try:
                result.append(self.get_product(actor, product_id))
            except NotFound:
                continue
        return result

    def list_published(self) -> list[PublishedProductView]:
        """Public read: each product's version that is open for new applications."""
        with self._uow_factory() as uow:
            products = uow.products.list_all()
        return [
            PublishedProductView.of(PublishedTerms.of(product.id, open_version))
            for product in products
            if (open_version := product.open_version) is not None
        ]

    def get_terms(self, product_id: str, version: int) -> PublishedTerms:
        """Published integration contract: terms of a published or retired version.

        Drafts are reported as missing. Called by other contexts through an adapter, so it has
        no caller identity; it only exposes terms that already passed maker-checker approval.
        """
        with self._uow_factory() as uow:
            product = uow.products.get(product_id)
        found = product.find(version) if product is not None else None
        if found is None or found.status is VersionStatus.DRAFT:
            raise NotFound(f"product {product_id} v{version} not found")
        return PublishedTerms.of(product_id, found)

    # --- Internals -----------------------------------------------------------------------

    def _run_idempotent(
        self,
        scope: str,
        command: _Command,
        attempt: Callable[[UnitOfWork], tuple[LoanProduct, ProductVersion]],
    ) -> VersionView:
        """Run `attempt` once per idempotency key; replays return the original response.

        Product changes, outbox events and the idempotency record commit in one unit of work.
        """
        key, fingerprint = command.idempotency_key, command.fingerprint()
        try:
            with self._uow_factory() as uow:
                replay = self._replay(uow, scope, key, fingerprint)
                if replay is not None:
                    return replay
                product, changed = attempt(uow)
                view = VersionView.of(product.id, changed)
                uow.outbox.append(product.pull_events())
                uow.idempotency.put(
                    scope,
                    key,
                    IdempotencyRecord(
                        fingerprint, f"{product.id}/{changed.number}", view.to_json()
                    ),
                )
                uow.commit()
                return view
        except IdempotencyConflict:
            raise
        except Conflict:
            # A concurrent request may have claimed the same key between our check and commit.
            with self._uow_factory() as uow:
                replay = self._replay(uow, scope, key, fingerprint)
            if replay is None:
                raise
            return replay

    @staticmethod
    def _replay(uow: UnitOfWork, scope: str, key: str, fingerprint: str) -> VersionView | None:
        record = uow.idempotency.get(scope, key)
        if record is None:
            return None
        if record.fingerprint != fingerprint:
            raise IdempotencyConflict("idempotency key was already used for a different request")
        return VersionView.from_json(record.response)

    @staticmethod
    def _load(uow: UnitOfWork, product_id: str, version: int) -> LoanProduct:
        product = uow.products.get(product_id)
        if product is None or product.find(version) is None:
            raise NotFound(f"product {product_id} v{version} not found")
        return product


def _check_limits(terms: VersionTerms) -> None:
    """Rules checked on draft, revision and publication, not on loading stored versions."""
    problem = term_problem(terms)
    if problem is not None:
        unit = terms.term_unit.value
        if terms.min_term < MIN_TERM_BY_UNIT[unit]:
            raise TermTooShort(problem, minimum=MIN_TERM_BY_UNIT[unit], term_unit=unit)
        raise TermTooLong(problem, maximum=MAX_TERM_BY_UNIT[unit], term_unit=unit)
    problem = fee_problem(terms)
    if problem is not None:
        raise FeeAboveLimit(problem)


def to_terms(data: TermsInput) -> VersionTerms:
    """Convert primitive command input into validated domain terms."""
    try:
        unit = TermUnit(data.term_unit)
    except ValueError:
        raise InvalidProduct(f"unsupported term unit {data.term_unit!r}") from None
    try:
        style = RepaymentStyle(data.repayment_style)
    except ValueError:
        raise InvalidProduct(f"unsupported repayment style {data.repayment_style!r}") from None
    return VersionTerms(
        currency=data.currency,
        min_amount=Money.of(data.min_amount, data.currency),
        max_amount=Money.of(data.max_amount, data.currency),
        term_unit=unit,
        allowed_terms=tuple(data.allowed_terms),
        repayment_style=style,
        monthly_interest_rate=_decimal(data.monthly_interest_rate, "monthly interest rate"),
        interest_basis=_interest_basis(data.interest_basis),
        fees=tuple(_fee(fee, data.currency) for fee in data.fees),
    )


def _interest_basis(value: str) -> InterestBasis:
    try:
        return InterestBasis(value)
    except ValueError:
        raise InvalidProduct(
            f"interest basis must be one of {[b.value for b in InterestBasis]}, got {value!r}"
        ) from None


def _fee(data: FeeInput, currency: str) -> Fee:
    try:
        kind = FeeKind(data.kind)
    except ValueError:
        raise InvalidProduct(f"unknown fee kind {data.kind!r}") from None
    value: Money | Decimal = (
        Money.of(data.value, currency)
        if kind is FeeKind.FIXED
        else _decimal(data.value, f"fee {data.name!r}")
    )
    return Fee(name=data.name, kind=kind, value=value)


def _decimal(text: str, what: str) -> Decimal:
    if not isinstance(text, str):
        raise InvalidProduct(f"{what} must be a decimal string")
    try:
        return Decimal(text)
    except InvalidOperation:
        raise InvalidProduct(f"{what} is not a valid decimal: {text!r}") from None
