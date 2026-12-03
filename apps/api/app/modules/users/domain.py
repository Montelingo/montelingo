from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Literal, get_args
from uuid import UUID

# The interface language of a grown-up's screens and emails (ADR 0011). A
# storage code, not a language tag: the web maps `me` to `sr-Latn-ME`. The
# content taught is Montenegrin in both.
Locale = Literal["me", "en"]
LOCALES: tuple[Locale, ...] = get_args(Locale)
DEFAULT_LOCALE: Locale = "me"
# The BCP 47 tag for each, for `lang` in an email's HTML.
LANGUAGE_TAGS: dict[Locale, str] = {"me": "sr-Latn-ME", "en": "en"}


@dataclass(frozen=True, slots=True)
class UserAccount:
    id: UUID
    email: str
    password_hash: str
    password_changed_at: datetime | None
    created_at: datetime
    updated_at: datetime
    # When the grown-up gave consent at sign-up, and to which policy version
    # (ADR 0008). None only for accounts created before #250.
    consent_accepted_at: datetime | None = None
    privacy_policy_version: str | None = None
    # ADR 0008's inactivity clock. None only where a test builds an account by hand.
    last_active_at: datetime | None = None
    inactivity_warning_sent_at: datetime | None = None
    locale: Locale = DEFAULT_LOCALE
