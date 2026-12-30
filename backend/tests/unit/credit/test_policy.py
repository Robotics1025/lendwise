"""ADR 0007: limit policy ladders and their draft/publish lifecycle."""

from datetime import timedelta

import pytest

from lending.credit.domain.events import LimitPolicyPublished, LimitPolicyRevised
from lending.credit.domain.policy import (
    InvalidPolicy,
    LimitLevel,
    LimitPolicy,
    LimitPolicyTerms,
    PolicyStatus,
)
from lending.shared.domain.model import StateConflict
from tests.credit_support import ladder, ugx
from tests.support import SUBMITTED_AT

T0 = SUBMITTED_AT


def test_seed_ladder_is_valid() -> None:
    terms = ladder()
    assert terms.top_level == 6
    assert terms.start_limit == ugx(100_000)
    assert terms.limit_at(3) == ugx(400_000)
    assert terms.limit_at(9) == ugx(2_000_000)  # clamped to the top


@pytest.mark.parametrize(
    "build",
    [
        lambda: ladder(amounts=()),
        lambda: ladder(amounts=("200000", "100000")),
        lambda: ladder(amounts=("100000", "100000")),
        lambda: ladder(amounts=("0", "100000")),
        lambda: ladder(start_level=7),
        lambda: ladder(start_level=0),
        lambda: ladder(default_after_days=0),
        lambda: LimitPolicyTerms(
            levels=(LimitLevel(2, ugx(1)),), start_level=1, default_after_days=30
        ),
        lambda: LimitPolicyTerms(
            levels=(LimitLevel(1, ugx(1)),), start_level=True, default_after_days=30
        ),
    ],
)
def test_malformed_ladders_are_rejected(build: object) -> None:
    with pytest.raises(InvalidPolicy):
        build()  # type: ignore[operator]


def test_author_can_publish_their_own_draft() -> None:
    policy = LimitPolicy()
    policy.draft(ladder(), author_id="pm-1", at=T0)
    published, retired = policy.publish(1, approver_id="pm-1", at=T0)
    assert retired is None
    assert published.status is PolicyStatus.PUBLISHED
    assert (published.author_id, published.approver_id) == ("pm-1", "pm-1")
    assert policy.in_force == published
    events = [e for e in policy.pull_events() if isinstance(e, LimitPolicyPublished)]
    assert len(events) == 1
    assert (events[0].author_id, events[0].approver_id) == ("pm-1", "pm-1")


def test_another_admin_can_revise_a_draft() -> None:
    policy = LimitPolicy()
    policy.draft(ladder(), author_id="pm-1", at=T0)
    revised = policy.revise(1, ladder(start_level=2), editor_id="pm-2", at=T0)
    assert revised.terms.start_level == 2
    assert revised.author_id == "pm-1"
    events = [e for e in policy.pull_events() if isinstance(e, LimitPolicyRevised)]
    assert len(events) == 1
    assert events[0].editor_id == "pm-2"


def test_publishing_retires_the_previous_version() -> None:
    policy = LimitPolicy()
    policy.draft(ladder(), author_id="pm-1", at=T0)
    policy.publish(1, approver_id="ap-1", at=T0)
    policy.draft(ladder(amounts=("50000", "150000")), author_id="pm-1", at=T0)
    later = T0 + timedelta(days=1)

    published, retired = policy.publish(2, approver_id="ap-1", at=later)

    assert retired is not None and retired.number == 1
    assert [v.status for v in policy.versions] == [PolicyStatus.RETIRED, PolicyStatus.PUBLISHED]
    assert policy.versions[0].retired_at == later
    assert policy.in_force == published
    events = [e for e in policy.pull_events() if isinstance(e, LimitPolicyPublished)]
    assert [e.retired_version for e in events] == [None, 1]


def test_one_draft_at_a_time_and_published_versions_are_immutable() -> None:
    policy = LimitPolicy()
    policy.draft(ladder(), author_id="pm-1", at=T0)
    with pytest.raises(StateConflict):
        policy.draft(ladder(), author_id="pm-1", at=T0)
    policy.publish(1, approver_id="ap-1", at=T0)
    with pytest.raises(StateConflict):
        policy.revise(1, ladder(), editor_id="pm-1", at=T0)
    with pytest.raises(StateConflict):
        policy.publish(1, approver_id="ap-2", at=T0)
