from __future__ import annotations

from datetime import date
from html import escape

from app.infrastructure.email import EmailMessage
from app.modules.users.domain import LANGUAGE_TAGS, Locale

# Both emails in the account's language (ADR 0011). Neither names a child.
ACCOUNT_DELETED_SUBJECT: dict[Locale, str] = {
    "me": "Tvoj Montelingo nalog je obrisan",
    "en": "Your Montelingo account has been deleted",
}
INACTIVITY_WARNING_SUBJECT: dict[Locale, str] = {
    "me": "Tvoj Montelingo nalog će uskoro biti obrisan",
    "en": "Your Montelingo account will be deleted soon",
}

_DELETED_PARAGRAPHS: dict[Locale, tuple[str, ...]] = {
    "me": (
        "Tvoj Montelingo nalog je obrisan, zajedno sa podacima svih igrača na njemu: "
        "imenima, napretkom i rezultatima igara.",
        "Brisanje se ne može poništiti. Iz rezervnih kopija podaci nestaju najkasnije za 28 dana.",
        "Ako poželiš da ponovo igrate, možeš napraviti novi nalog.",
    ),
    "en": (
        "Your Montelingo account has been deleted, together with the data of every "
        "player on it: their names, progress and game results.",
        "This cannot be undone. The data is removed from our backups within 28 days.",
        "If you would like to play again, you can create a new account.",
    ),
}

# The sign-in link goes after the third paragraph.
_WARNING_PARAGRAPHS: dict[Locale, tuple[str, ...]] = {
    "me": (
        "Na tvoj Montelingo nalog niko se nije prijavio duže vrijeme.",
        "Da ne bismo čuvali podatke koji više nisu potrebni, nalog i podaci svih igrača "
        "na njemu biće obrisani nakon {date}",
        "Ako želiš da ga zadržiš, samo se prijavi prije tog dana:",
        "Ako ne uradiš ništa, nalog se briše i to se ne može poništiti.",
    ),
    "en": (
        "Nobody has signed in to your Montelingo account for a long time.",
        "So that we do not keep data that is no longer needed, the account and the data "
        "of every player on it will be deleted after {date}.",
        "To keep it, just sign in before that day:",
        "If you do nothing, the account is deleted and this cannot be undone.",
    ),
}

_MONTHS = (
    "January February March April May June July August September October November December"
).split()


def format_deletion_date(day: date, locale: Locale) -> str:
    """'31. 12. 2026.' in Montenegrin, '31 December 2026' in English."""
    if locale == "en":
        return f"{day.day} {_MONTHS[day.month - 1]} {day.year}"
    return f"{day.day}. {day.month}. {day.year}."


def _message(
    *,
    to: str,
    subject: str,
    paragraphs: tuple[str, ...],
    locale: Locale,
    link: str | None = None,
) -> EmailMessage:
    """Plain text and HTML with the same paragraphs; the link, if any, after the third."""
    text = list(paragraphs)
    html = [escape(paragraph) for paragraph in paragraphs]
    if link is not None:
        text.insert(3, link)
        href = escape(link, quote=True)
        html.insert(3, f'<a href="{href}">{href}</a>')
    html_body = (
        "<!DOCTYPE html>\n"
        f'<html lang="{LANGUAGE_TAGS[locale]}"><head><meta charset="utf-8">'
        f"<title>{escape(subject)}</title></head>"
        '<body style="font-family: Arial, sans-serif; color: #333;">'
        + "".join(f"<p>{part}</p>" for part in html)
        + "</body></html>\n"
    )
    return EmailMessage(
        to=to, subject=subject, text_body="\n\n".join(text) + "\n", html_body=html_body
    )


def account_deleted_email(*, to: str, locale: Locale) -> EmailMessage:
    """The confirmation after an account is deleted. It names no child (ADR 0008)."""
    return _message(
        to=to,
        subject=ACCOUNT_DELETED_SUBJECT[locale],
        paragraphs=_DELETED_PARAGRAPHS[locale],
        locale=locale,
    )


def inactivity_warning_email(
    *, to: str, deletion_date: date, sign_in_link: str, locale: Locale
) -> EmailMessage:
    """The warning before an inactive account is deleted (ADR 0008). It names no child,
    says when the account goes, and that signing in keeps it.
    """
    when = format_deletion_date(deletion_date, locale)
    paragraphs = tuple(paragraph.format(date=when) for paragraph in _WARNING_PARAGRAPHS[locale])
    return _message(
        to=to,
        subject=INACTIVITY_WARNING_SUBJECT[locale],
        paragraphs=paragraphs,
        locale=locale,
        link=sign_in_link,
    )
