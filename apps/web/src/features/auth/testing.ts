// Test support: the auth messages as the catalogs render them, so tests check
// the text through the catalogs (ADR 0011) without spelling it out.

import { createTranslator } from "next-intl";

import { MESSAGES } from "@/i18n/messages";
import { type Locale, languageTag } from "@/lib/locale";

import {
  type AuthMessageKey,
  type AuthTranslate,
  authTranslate,
} from "./model/messages";

/** The translator the forms use, in one interface language (default `me`). */
export function testAuthTranslate(locale: Locale = "me"): AuthTranslate {
  return authTranslate(
    createTranslator({
      locale: languageTag(locale),
      messages: MESSAGES[locale],
      namespace: "auth.messages",
    }),
  );
}

const t = testAuthTranslate();

// Every message as the Montenegrin form shows it, by key.
function montenegrin<Key extends AuthMessageKey>(keys: readonly Key[]) {
  return Object.fromEntries(keys.map((key) => [key, t(key)])) as Record<
    Key,
    string
  >;
}

export const validationMessages = montenegrin([
  "emailRequired",
  "emailInvalid",
  "passwordRequired",
  "passwordTooShort",
  "passwordTooLong",
  "passwordLength",
  "signInPassword",
  "confirmPasswordRequired",
  "passwordsDiffer",
  "parentalConsentRequired",
]);

export const authErrorMessages = montenegrin([
  "invalidCredentials",
  "invalidPassword",
  "emailTaken",
  "invalidResetToken",
  "privacyPolicyOutdated",
  "rateLimited",
  "invalidInput",
  "unreachable",
  "signInAfterSignUp",
  "generic",
]);

const signOutT = createTranslator({
  locale: languageTag("me"),
  messages: MESSAGES.me,
  namespace: "auth.signOut",
});

/** Sign-out's failure, as the Montenegrin screens show it. */
export const signOutMessages = { signOutFailed: signOutT("failed") };
