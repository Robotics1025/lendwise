"""Roles mirror the `Role` union in packages/api-types (contract B0)."""

from lending.shared.application.security import Role


def test_roles_match_the_api_contract() -> None:
    assert {r.value for r in Role} == {
        "borrower",
        "admin",
        "auditor",
    }
