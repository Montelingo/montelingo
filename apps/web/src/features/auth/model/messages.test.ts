import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import { MESSAGES } from "@/i18n/messages";
import { type Locale, languageTag } from "@/lib/locale";

import { testAuthTranslate } from "../testing";

function formT(locale: Locale) {
  return createTranslator({
    locale: languageTag(locale),
    messages: MESSAGES[locale],
    namespace: "auth.form",
  });
}

describe("the error summary's count (ICU plurals)", () => {
  it.each([
    [1, "Ispravi 1 stvar ispod"],
    [2, "Ispravi 2 stvari ispod"],
    [4, "Ispravi 4 stvari ispod"],
    [5, "Ispravi 5 stvari ispod"],
    [11, "Ispravi 11 stvari ispod"],
    [21, "Ispravi 21 stvar ispod"],
    [22, "Ispravi 22 stvari ispod"],
  ])("says how many things to fix for %i, in Montenegrin", (count, line) => {
    expect(formT("me")("fixBelow", { count })).toBe(line);
  });

  it.each([
    [1, "Fix 1 thing below"],
    [2, "Fix 2 things below"],
    [21, "Fix 21 things below"],
  ])("says how many things to fix for %i, in English", (count, line) => {
    expect(formT("en")("fixBelow", { count })).toBe(line);
  });
});

describe("the rate-limit wait (ICU plurals)", () => {
  it.each([
    ["rateLimitedSeconds", 1, "za 1 sekundu."],
    ["rateLimitedSeconds", 3, "za 3 sekunde."],
    ["rateLimitedSeconds", 45, "za 45 sekundi."],
    ["rateLimitedSeconds", 21, "za 21 sekundu."],
    ["rateLimitedMinutes", 1, "za 1 minut."],
    ["rateLimitedMinutes", 2, "za 2 minuta."],
    ["rateLimitedHours", 2, "za 2 sata."],
    ["rateLimitedHours", 5, "za 5 sati."],
  ] as const)("%s for %i says %s in Montenegrin", (key, count, ending) => {
    expect(testAuthTranslate("me")(key, { count })).toBe(
      `Previše pokušaja. Pokušaj ponovo ${ending}`,
    );
  });

  it("is in English when the interface is", () => {
    expect(testAuthTranslate("en")("rateLimitedMinutes", { count: 2 })).toBe(
      "Too many tries. Try again in 2 minutes.",
    );
  });
});

describe("authTranslate", () => {
  it("fills in the password limits every rule may quote", () => {
    expect(testAuthTranslate("me")("passwordLength")).toBe(
      "Lozinka mora imati od 8 do 128 znakova.",
    );
    expect(testAuthTranslate("en")("signInPassword")).toBe(
      "Enter your password (at most 128 characters).",
    );
  });
});
