from __future__ import annotations

from dataclasses import dataclass
from enum import Enum

from app.schemas.common import ErrorDetail


class ErrorCode(str, Enum):
    VALIDATION_ERROR = "validation_error"
    AUTHENTICATION_ERROR = "authentication_error"
    AUTHORIZATION_ERROR = "authorization_error"
    NOT_FOUND = "not_found"
    METHOD_NOT_ALLOWED = "method_not_allowed"
    CONFLICT = "conflict"
    RATE_LIMITED = "rate_limited"
    UNEXPECTED_ERROR = "internal_server_error"
    BAD_REQUEST = "bad_request"
    SERVICE_UNAVAILABLE = "service_unavailable"
    INVALID_CREDENTIALS = "invalid_credentials"
    EMAIL_TAKEN = "email_taken"
    INVALID_RESET_TOKEN = "invalid_reset_token"
    NOT_IMPLEMENTED = "not_implemented"
    CONTENT_NOT_FOUND = "content_not_found"
    CHAPTER_LOCKED = "chapter_locked"
    GAME_LOCKED = "game_locked"
    NO_LEARNED_WORDS = "no_learned_words"
    PLAYERS_LIMIT = "players_limit"
    PLAYER_NOT_FOUND = "player_not_found"
    PLAYER_NOT_ACTIVE = "player_not_active"
    PRIVACY_POLICY_OUTDATED = "privacy_policy_outdated"
    INVALID_PASSWORD = "invalid_password"


@dataclass
class ApiError(Exception):
    code: ErrorCode | str
    message: str
    status_code: int = 400
    details: list[ErrorDetail] | None = None

    @property
    def stable_code(self) -> str:
        return self.code.value if isinstance(self.code, ErrorCode) else str(self.code)

    def __str__(self) -> str:
        return self.message
