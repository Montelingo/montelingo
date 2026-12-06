import { createTranslator } from "next-intl";

import { MESSAGES } from "@/i18n/messages";
import { DEFAULT_LOCALE, type Locale, languageTag } from "@/lib/locale";

import type { GatePuzzle } from "./model/gate";

/** The gate's catalog messages in one interface language, for tests. */
export function gateT(locale: Locale = DEFAULT_LOCALE) {
  return createTranslator({
    locale: languageTag(locale),
    messages: MESSAGES[locale],
    namespace: "grownUps.gate",
  });
}

/** The gate's heading for `puzzle`: "Pritisni i drži broj devet". */
export function gateHeading(
  puzzle: GatePuzzle,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const t = gateT(locale);
  return t.markup("title", {
    word: t("number", { digit: String(puzzle.target) }),
    number: (chunks) => chunks,
  });
}
