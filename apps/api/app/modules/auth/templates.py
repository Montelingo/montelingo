from __future__ import annotations

from html import escape

from app.infrastructure.email import EmailMessage
from app.modules.users.domain import LANGUAGE_TAGS, Locale

# In the account's language (ADR 0011). Each placeholder is filled in, the
# link escaped for the HTML.
_COPY: dict[Locale, dict[str, str]] = {
    "me": {
        "subject": "Nova lozinka za tvoj Montelingo nalog",
        "asked": "Neko je zatražio novu lozinku za tvoj Montelingo nalog.",
        "open": "Da izabereš novu lozinku, otvori ovaj link:",
        "button": "Izaberi novu lozinku",
        "paste": "Ili zalijepi ovaj link u pregledač:",
        "expires": "Link važi {expiry} i može se iskoristiti jednom.",
        "ignore": "Ako ovo nije tvoj zahtjev, zanemari ovaj email. Lozinka ostaje ista.",
    },
    "en": {
        "subject": "Reset your Montelingo password",
        "asked": "Someone asked to reset the password for your Montelingo account.",
        "open": "To choose a new password, open this link:",
        "button": "Choose a new password",
        "paste": "Or paste this link into your browser:",
        "expires": "The link expires in {expiry} and works once.",
        "ignore": "If you did not ask for this, ignore this email. Your password stays the same.",
    },
}


def minutes(count: int, locale: Locale) -> str:
    """'1 minute' / '5 minutes'; in Montenegrin '1 minut', '2 minuta', '21 minut'."""
    if locale == "en":
        return f"{count} minute{'' if count == 1 else 's'}"
    # Montenegrin `one` (as Intl's sr rules): ends in 1, but not in 11. Every
    # other count takes the genitive plural, which for "minut" is "minuta".
    one = count % 10 == 1 and count % 100 != 11
    return f"{count} {'minut' if one else 'minuta'}"


def password_reset_email(
    *, to: str, reset_link: str, expires_in_minutes: int, locale: Locale
) -> EmailMessage:
    """The password reset email. It carries no personal data beyond the link."""
    copy = _COPY[locale]
    expires = copy["expires"].format(expiry=minutes(expires_in_minutes, locale))
    text_body = f"{copy['asked']}\n\n{copy['open']}\n{reset_link}\n\n{expires}\n{copy['ignore']}\n"
    link = escape(reset_link, quote=True)
    html_body = (
        "<!DOCTYPE html>\n"
        f'<html lang="{LANGUAGE_TAGS[locale]}"><head><meta charset="utf-8">'
        f"<title>{escape(copy['subject'])}</title></head>"
        '<body style="font-family: Arial, sans-serif; color: #333;">'
        f"<p>{escape(copy['asked'])}</p>"
        f'<p><a href="{link}">{escape(copy["button"])}</a></p>'
        f"<p>{escape(copy['paste'])}<br>{link}</p>"
        f"<p>{escape(expires)} {escape(copy['ignore'])}</p>"
        "</body></html>\n"
    )
    return EmailMessage(to=to, subject=copy["subject"], text_body=text_body, html_body=html_body)
