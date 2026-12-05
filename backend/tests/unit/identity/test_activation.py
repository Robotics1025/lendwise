from lending.identity.domain.activation import FollowUpOutcome, parse_outcome


def test_parse_outcome_accepts_only_known_outcomes() -> None:
    assert parse_outcome("contacted") is FollowUpOutcome.CONTACTED
    assert parse_outcome("declined") is FollowUpOutcome.DECLINED
    assert parse_outcome("Contacted") is None
    assert parse_outcome("") is None
