from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import timedelta
from uuid import UUID

from sqlalchemy.exc import IntegrityError

from app.core.errors import ApiError, ErrorCode
from app.core.security import (
    DUMMY_PASSWORD_HASH,
    Clock,
    PasswordHasher,
    SecureToken,
    in_hash_thread,
)
from app.db.transaction import TransactionManager
from app.infrastructure.email import EmailSender, EmailSendError
from app.modules.progress.repository import LearningProfileRepository
from app.modules.users.domain import DEFAULT_LOCALE, Locale, UserAccount
from app.modules.users.privacy import PRIVACY_POLICY_VERSION
from app.modules.users.service import UsersService

from .repository import AuthRepository
from .templates import password_reset_email

INVALID_CREDENTIALS = "Invalid email or password."
INVALID_RESET_TOKEN = "This password reset link is invalid or has expired."
# A signed-in request moves the account's last_active_at at most this often
# (ADR 0008), so using the app is not a write on every request.
ACTIVITY_WRITE_INTERVAL = timedelta(days=1)


@dataclass(frozen=True, slots=True)
class SignInResult:
    user: UserAccount
    token: str


@dataclass(frozen=True, slots=True)
class ResolvedSession:
    user: UserAccount
    session_id: UUID
    # The player the session plays as (ADR 0007). None until it is resolved.
    active_learning_profile_id: UUID | None = None


@dataclass(frozen=True, slots=True)
class PasswordResetIssued:
    email: str
    token: str
    # The email goes in the account's language (ADR 0011).
    locale: Locale


class AuthService:
    def __init__(
        self,
        repository: AuthRepository,
        password_hasher: PasswordHasher,
        token: type[SecureToken],
        clock: Clock,
        transaction_manager: TransactionManager,
        *,
        users_service: UsersService | None = None,
        learning_profile_repository: LearningProfileRepository | None = None,
        session_ttl: int = 30 * 24 * 60 * 60,
        password_reset_ttl: int = 30 * 60,
        email_sender: EmailSender | None = None,
        web_base_url: str = "http://localhost:3000",
    ) -> None:
        self.repository = repository
        self.password_hasher = password_hasher
        self.token = token
        self.clock = clock
        self.transaction_manager = transaction_manager
        self.users_service = users_service
        self.learning_profile_repository = learning_profile_repository
        self.session_ttl = session_ttl
        self.password_reset_ttl = password_reset_ttl
        self.email_sender = email_sender
        self.web_base_url = web_base_url.rstrip("/")

    async def sign_up(
        self,
        *,
        email: str,
        password: str,
        privacy_policy_version: str,
        locale: Locale = DEFAULT_LOCALE,
    ) -> UserAccount:
        if self.users_service is None:
            raise RuntimeError("UsersService is not configured.")
        if self.learning_profile_repository is None:
            raise RuntimeError("LearningProfileRepository is not configured.")

        # A stale page must not record consent to a text the grown-up did not see.
        if privacy_policy_version != PRIVACY_POLICY_VERSION:
            raise ApiError(
                ErrorCode.PRIVACY_POLICY_OUTDATED,
                "The privacy policy has changed. Reload it and accept the current version.",
                status_code=409,
            )

        normalized_email = email.strip().lower()

        if password == normalized_email:
            raise ApiError(
                ErrorCode.VALIDATION_ERROR, "Password must not equal email.", status_code=422
            )

        if not 8 <= len(password) <= 128:
            raise ApiError(
                ErrorCode.VALIDATION_ERROR,
                "Password must contain between 8 and 128 characters.",
                status_code=422,
            )

        # Before the transaction: a connection is not held while Argon2 runs.
        password_hash = await in_hash_thread(self.password_hasher.hash, password)

        try:
            async with self.transaction_manager.transaction():
                existing_user = await self.users_service.get_by_email(normalized_email)
                if existing_user is not None:
                    raise ApiError(ErrorCode.EMAIL_TAKEN, "Email already exists.", status_code=409)

                user = await self.users_service.create_user(
                    email=normalized_email,
                    password_hash=password_hash,
                    consent_accepted_at=self.clock.now(),
                    privacy_policy_version=privacy_policy_version,
                    locale=locale,
                )
                await self.learning_profile_repository.create_for_user(user.id)

            return user

        except IntegrityError as exc:
            original = exc.orig
            cause = getattr(original, "__cause__", None)

            sqlstate = getattr(original, "sqlstate", None)
            constraint_name = getattr(cause, "constraint_name", None)

            if sqlstate == "23505" and constraint_name == "uq_users_email_lower":
                raise ApiError(
                    ErrorCode.EMAIL_TAKEN,
                    "Email already exists.",
                    status_code=409,
                ) from exc

            raise

    async def sign_in(
        self, *, email: str, password: str, current_cookie: str | None = None
    ) -> SignInResult:
        # Verify, and rehash if needed, with no transaction open: a connection
        # is not held while Argon2 runs, so a burst of sign-ins cannot drain the
        # pool. An unknown email still costs a verify, against a dummy hash.
        async with self.transaction_manager.transaction():
            user = await self.repository.get_user_by_email(email.strip().lower())
        password_hash = user.password_hash if user else DUMMY_PASSWORD_HASH

        verified = await in_hash_thread(self.password_hasher.verify, password, password_hash)
        if not verified or user is None:
            raise ApiError(ErrorCode.INVALID_CREDENTIALS, INVALID_CREDENTIALS, status_code=401)

        new_hash = (
            await in_hash_thread(self.password_hasher.hash, password)
            if self.password_hasher.needs_rehash(user.password_hash)
            else None
        )

        async with self.transaction_manager.transaction():
            if new_hash is not None:
                await self.repository.update_password(user.id, new_hash)

            now = self.clock.now()
            raw_token = self.token.generate()
            # Signing in is activity: it restarts the inactivity clock (ADR 0008).
            await self.repository.record_activity(user.id, now=now, stale_before=now)

            if current_cookie is not None:
                await self.repository.delete_session(self.token.hash(current_cookie))

            # A new session starts with the player chosen last (ADR 0007).
            player = (
                await self.learning_profile_repository.last_chosen(user.id)
                if self.learning_profile_repository is not None
                else None
            )
            await self.repository.create_session(
                user_id=user.id,
                token_hash=self.token.hash(raw_token),
                expires_at=now + timedelta(seconds=self.session_ttl),
                last_seen_at=now,
                active_learning_profile_id=player.id if player is not None else None,
            )
            return SignInResult(user=user, token=raw_token)

    async def sign_out(self, cookie: str | None) -> None:
        if cookie is None:
            return
        async with self.transaction_manager.transaction():
            await self.repository.delete_session(self.token.hash(cookie))

    async def resolve_session(self, cookie: str | None) -> ResolvedSession | None:
        if cookie is None:
            return None

        session = await self.repository.get_session(self.token.hash(cookie))
        if session is None:
            return None

        now = self.clock.now()
        if session.expires_at <= now:
            async with self.transaction_manager.transaction():
                await self.repository.delete_session(self.token.hash(cookie))
            return None

        user = await self.repository.get_user_by_id(session.user_id)
        if user is None:
            return None
        stale_before = now - ACTIVITY_WRITE_INTERVAL
        if (
            user.last_active_at is None
            or user.last_active_at <= stale_before
            or user.inactivity_warning_sent_at is not None
        ):
            async with self.transaction_manager.transaction():
                await self.repository.record_activity(user.id, now=now, stale_before=stale_before)
        return ResolvedSession(
            user=user,
            session_id=session.id,
            active_learning_profile_id=session.active_learning_profile_id,
        )

    async def request_password_reset(self, email: str) -> PasswordResetIssued | None:
        """Issues a reset token for an existing user, replacing earlier unused ones.

        Returns None for an unknown email, and the caller answers the same way.
        """
        async with self.transaction_manager.transaction():
            user = await self.repository.get_user_by_email(email.strip().lower())
            if user is None:
                return None

            raw_token = self.token.generate()
            await self.repository.replace_reset_token(
                user_id=user.id,
                token_hash=self.token.hash(raw_token),
                expires_at=self.clock.now() + timedelta(seconds=self.password_reset_ttl),
            )
            return PasswordResetIssued(email=user.email, token=raw_token, locale=user.locale)

    async def send_password_reset_email(self, issued: PasswordResetIssued) -> None:
        """Emails the reset link. A delivery failure is logged by the sender, not raised,
        so it never changes the answer to the reset request.
        """
        if self.email_sender is None:
            raise RuntimeError("EmailSender is not configured.")
        message = password_reset_email(
            to=issued.email,
            reset_link=f"{self.web_base_url}/reset-password?token={issued.token}",
            expires_in_minutes=math.ceil(self.password_reset_ttl / 60),
            locale=issued.locale,
        )
        try:
            await self.email_sender.send(message)
        except EmailSendError:
            pass

    async def confirm_password_reset(self, *, token: str, new_password: str) -> None:
        """Consumes the token, sets the new password and revokes every session, atomically.

        Does not sign the user in.
        """
        async with self.transaction_manager.transaction():
            now = self.clock.now()
            user_id = await self.repository.consume_reset_token(self.token.hash(token), now=now)
            if user_id is None:
                raise ApiError(ErrorCode.INVALID_RESET_TOKEN, INVALID_RESET_TOKEN, status_code=400)

            # Inside the transaction, so it runs only for a valid token, and the
            # token and the password change together. Resets are rare, and the
            # hashing threads are bounded.
            new_hash = await in_hash_thread(self.password_hasher.hash, new_password)
            await self.repository.update_password(user_id, new_hash, password_changed_at=now)
            await self.repository.delete_user_sessions(user_id)
