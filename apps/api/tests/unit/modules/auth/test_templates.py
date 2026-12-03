"""The password reset email in the account's language (ADR 0011, #316)."""

from __future__ import annotations

import pytest

from app.modules.auth.templates import password_reset_email
from app.modules.users.domain import Locale

LINK = "https://app.example/reset-password?token=abc"


def test_the_montenegrin_email() -> None:
    message = password_reset_email(
        to="ana@example.com", reset_link=LINK, expires_in_minutes=30, locale="me"
    )

    assert message.to == "ana@example.com"
    assert message.subject == "Nova lozinka za tvoj Montelingo nalog"
    assert LINK in message.text_body
    assert "Link važi 30 minuta i može se iskoristiti jednom." in message.text_body
    assert message.html_body is not None
    assert '<html lang="sr-Latn-ME">' in message.html_body
    assert f'<a href="{LINK}">' in message.html_body


def test_the_english_email() -> None:
    message = password_reset_email(
        to="ana@example.com", reset_link=LINK, expires_in_minutes=30, locale="en"
    )

    assert message.subject == "Reset your Montelingo password"
    assert LINK in message.text_body
    assert "The link expires in 30 minutes and works once." in message.text_body
    assert message.html_body is not None
    assert '<html lang="en">' in message.html_body


@pytest.mark.parametrize(
    ("minutes", "me", "en"),
    [
        (1, "1 minut", "1 minute "),
        (2, "2 minuta", "2 minutes"),
        (5, "5 minuta", "5 minutes"),
        (11, "11 minuta", "11 minutes"),
        (12, "12 minuta", "12 minutes"),
        (14, "14 minuta", "14 minutes"),
        (21, "21 minut", "21 minutes"),
        (24, "24 minuta", "24 minutes"),
        (101, "101 minut", "101 minutes"),
        (111, "111 minuta", "111 minutes"),
    ],
)
def test_the_expiry_is_pluralised_in_each_language(minutes: int, me: str, en: str) -> None:
    montenegrin = password_reset_email(
        to="a@example.com", reset_link=LINK, expires_in_minutes=minutes, locale="me"
    )
    english = password_reset_email(
        to="a@example.com", reset_link=LINK, expires_in_minutes=minutes, locale="en"
    )

    assert f"važi {me} " in montenegrin.text_body
    assert f"expires in {en}" in english.text_body


@pytest.mark.parametrize("locale", ["me", "en"])
def test_the_link_is_escaped_in_the_html(locale: Locale) -> None:
    link = 'https://app.example/reset-password?token=a&b="<x>'

    message = password_reset_email(
        to="a@example.com",
        reset_link=link,
        expires_in_minutes=30,
        locale=locale,
    )

    assert message.html_body is not None
    assert "&amp;b=&quot;&lt;x&gt;" in message.html_body
    assert '"<x>' not in message.html_body
    # The plain text carries the link as it is.
    assert link in message.text_body
