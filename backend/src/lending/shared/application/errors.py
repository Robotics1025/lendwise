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
