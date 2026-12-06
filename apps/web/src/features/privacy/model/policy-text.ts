import type { MDXContent } from "mdx/types";

import type { Locale } from "@/lib/locale";

import PolicyEn from "../content/2026-12-01.en.mdx";
import PolicyMe from "../content/2026-12-01.mdx";

/**
 * The texts of the version in force (`PRIVACY_POLICY_VERSION`): one version,
 * a text per interface language (#325), `content/<version>.mdx` in
 * Montenegrin and `content/<version>.en.mdx` in English. A new version
 * replaces both imports.
 */
const TEXTS: { me: MDXContent; en?: MDXContent } = {
  me: PolicyMe,
  en: PolicyEn,
};

/** The text to show in `locale`, or the Montenegrin while it has none. */
export function policyText(locale: Locale): {
  Text: MDXContent;
  isFallback: boolean;
} {
  const text = TEXTS[locale];
  return text === undefined
    ? { Text: TEXTS.me, isFallback: true }
    : { Text: text, isFallback: false };
}
