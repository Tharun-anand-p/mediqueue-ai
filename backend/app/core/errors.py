"""Domain errors shared by the engine and the routers."""

from __future__ import annotations


class DomainError(Exception):
    """A rule of the product said no.

    ``code`` is a stable machine-readable string the frontend switches on;
    ``message`` is shown to the user; ``status`` is the HTTP status the router
    should return.
    """

    def __init__(self, code: str, message: str, status: int = 409, **extra: object) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.extra = extra

    def to_dict(self) -> dict:
        payload: dict = {"code": self.code, "message": self.message}
        if self.extra:
            payload.update(self.extra)
        return payload
