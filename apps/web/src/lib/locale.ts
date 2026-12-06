/**
 * Montenegrin in Latin script: the language of every taught word (ADR 0011),
 * for `lang` attributes and `Intl` on word text. A word is Montenegrin on an
 * English screen too: render it with `<Word>`.
 */
export const MONTENEGRIN = "sr-Latn-ME";

/**
 * The interface languages (ADR 0011): the grown-up's choice, kept on the
 * account and in the `NEXT_LOCALE` cookie. Storage codes, not language tags:
 * `Intl` reads `me` as English, so `lang` and `Intl` always get
 * `languageTag(locale)`.
 */
export const LOCALES = ["me", "en"] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "me";

/** The cookie that carries the interface language (next-intl's name). */
export const LOCALE_COOKIE = "NEXT_LOCALE";

/** A cookie's value as a language: anything unknown or missing is `me`. */
export function parseLocale(value: string | undefined): Locale {
  return LOCALES.find((locale) => locale === value) ?? DEFAULT_LOCALE;
}

const LANGUAGE_TAGS = {
  me: MONTENEGRIN,
  en: "en",
} as const satisfies Record<Locale, string>;

export type LanguageTag = (typeof LANGUAGE_TAGS)[Locale];

/** The BCP 47 tag for `<html lang>`, `Intl` and next-intl's formatting. */
export function languageTag(locale: Locale): LanguageTag {
  return LANGUAGE_TAGS[locale];
}

/** The interface language of a tag, as next-intl's `useLocale()` gives it. */
export function localeOfTag(tag: string): Locale {
  return (
    LOCALES.find((locale) => LANGUAGE_TAGS[locale] === tag) ?? DEFAULT_LOCALE
  );
}
