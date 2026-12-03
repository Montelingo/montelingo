// Form limits and the typed message keys, kept free of zod so that error
// mapping (errors.ts) can use them without pulling the schemas into every
// bundle that shows an error. The text itself is in the catalogs, under
// `auth.messages` (ADR 0011).

import type { Messages } from "@/i18n/messages";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/** A message of the `auth.messages` catalog namespace. */
export type AuthMessageKey = keyof Messages["auth"]["messages"];

type MessageValues = Record<string, string | number>;

/**
 * Turns a message key into the text in the interface language. Validation
 * and error mapping take one, so a form's state holds text ready to show.
 */
export type AuthTranslate = (
  key: AuthMessageKey,
  values?: MessageValues,
) => string;

/**
 * Wraps next-intl's translator for `auth.messages` (`useTranslations` or
 * `createTranslator`), adding the password limits every rule may quote.
 */
export function authTranslate(
  t: (key: AuthMessageKey, values?: MessageValues) => string,
): AuthTranslate {
  return (key, values) =>
    t(key, { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH, ...values });
}
