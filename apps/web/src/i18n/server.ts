import "server-only";

import { cookies } from "next/headers";

import {
  type LanguageTag,
  languageTag,
  type Locale,
  LOCALE_COOKIE,
  parseLocale,
} from "@/lib/locale";

import { type Messages, MESSAGES } from "./messages";

/**
 * The interface language of this request, from the `NEXT_LOCALE` cookie
 * (ADR 0011). Never an API call: the web sets the cookie from the account at
 * sign-in. A prerendered page (`/play/offline`) has no cookies and gets `me`.
 */
export async function getRequestLocale(): Promise<Locale> {
  return parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
}

/** This request's language tag and messages, for next-intl and the root layout. */
export async function getRequestIntl(): Promise<{
  locale: LanguageTag;
  messages: Messages;
}> {
  const locale = await getRequestLocale();
  return { locale: languageTag(locale), messages: MESSAGES[locale] };
}
