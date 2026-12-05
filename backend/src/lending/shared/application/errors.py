"""Errors raised by application services, independent of transport."""


class ApplicationError(Exception):
    pass


class NotFound(ApplicationError):
    pass


class PermissionDenied(ApplicationError):
    pass


class Conflict(ApplicationError):
    """The request conflicts with stored state (stale version, duplicate id)."""


class IdempotencyConflict(Conflict):
    """An idempotency key was reused with a different request."""


class InvalidRequest(ApplicationError):
    """The request is malformed in a way only the application can tell (e.g. a bad cursor)."""


class CodedError(ApplicationError):
    """An error that names its own HTTP status and machine-readable code.

    Lets a context define precise API errors (e.g. `invalid_credentials`) without the shared
    error mapping importing that context.
    """

    status_code: int = 400
    error_code: str = "bad_request"

    def __init__(self, *args: object, field: str | None = None) -> None:
        super().__init__(*args)
        self.field = field  # the request field at fault, listed under `fields` (ADR 0022)

    def extra(self) -> dict[str, object]:
        """Additional fields for the error body, next to `error` and `detail`."""
        return {}
