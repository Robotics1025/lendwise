"""Errors with their own API codes (docs/api/mvp-contract.md "Data-rights requests")."""

from __future__ import annotations

from lending.shared.application.errors import CodedError


class OpenRequestExists(CodedError):
    """The borrower already has an open request of this kind; one at a time per kind."""

    status_code = 409
    error_code = "data_request_open"

    def __init__(self, request_id: str) -> None:
        super().__init__("an open request of this kind already exists")
        self.request_id = request_id

    def extra(self) -> dict[str, object]:
        return {"request_id": self.request_id}
