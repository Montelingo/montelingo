"""The account emails in the account's language (ADR 0011, #316)."""

from __future__ import annotations

from datetime import date

import pytest

from app.modules.account.templates import (
    account_deleted_email,
    format_deletion_date,
    inactivity_warning_email,
)
from app.modules.users.domain import Locale

SIGN_IN = "https://app.example/sign-in"


def test_the_deleted_email_in_montenegrin() -> None:
    message = account_deleted_email(to="ana@example.com", locale="me")

    assert message.subject == "Tvoj Montelingo nalog je obrisan"
    assert "28 dana" in message.text_body
    assert message.html_body is not None
    assert '<html lang="sr-Latn-ME">' in message.html_body


def test_the_deleted_email_in_english() -> None:
    message = account_deleted_email(to="ana@example.com", locale="en")

    assert message.subject == "Your Montelingo account has been deleted"
    assert "28 days" in message.text_body
    assert message.html_body is not None
    assert '<html lang="en">' in message.html_body
    assert "dana" not in message.text_body


def test_the_warning_in_montenegrin() -> None:
    message = inactivity_warning_email(
        to="ana@example.com", deletion_date=date(2026, 12, 31), sign_in_link=SIGN_IN, locale="me"
    )

    assert message.subject == "Tvoj Montelingo nalog će uskoro biti obrisan"
    assert "obrisani nakon 31. 12. 2026." in message.text_body
    assert SIGN_IN in message.text_body


def test_the_warning_in_english() -> None:
    message = inactivity_warning_email(
        to="ana@example.com", deletion_date=date(2026, 12, 31), sign_in_link=SIGN_IN, locale="en"
    )

    assert message.subject == "Your Montelingo account will be deleted soon"
    assert "deleted after 31 December 2026." in message.text_body
    assert SIGN_IN in message.text_body
    assert message.html_body is not None
    assert f'<a href="{SIGN_IN}">' in message.html_body


@pytest.mark.parametrize(("locale", "expected"), [("me", "1. 3. 2027."), ("en", "1 March 2027")])
def test_the_deletion_date_is_written_as_each_language_writes_dates(
    locale: Locale, expected: str
) -> None:
    assert format_deletion_date(date(2027, 3, 1), locale) == expected


@pytest.mark.parametrize("locale", ["me", "en"])
def test_the_sign_in_link_is_escaped_in_the_html(locale: Locale) -> None:
    link = 'https://app.example/sign-in?a=1&b="<x>'

    message = inactivity_warning_email(
        to="a@example.com",
        deletion_date=date(2026, 12, 31),
        sign_in_link=link,
        locale=locale,
    )

    assert message.html_body is not None
    assert "&amp;b=&quot;&lt;x&gt;" in message.html_body
    assert '"<x>' not in message.html_body
