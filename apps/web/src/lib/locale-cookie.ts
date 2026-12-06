import { type Locale, LOCALE_COOKIE } from "./locale";

/** How long the browser keeps the interface language: a year. */
const LOCALE_COOKIE_MAX_AGE_S = 60 * 60 * 24 * 365;

/**
 * Keeps the interface language in the `NEXT_LOCALE` cookie (ADR 0011), which
 * the server reads for every page. Browser only. Not `HttpOnly`: the browser
 * writes it, and it holds only "me" or "en". A `router.refresh()` after it
 * renders the page in the new language.
 */
export function writeLocaleCookie(locale: Locale): void {
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE_S}; SameSite=Lax`;
}
