import { describe, expect, it } from "vitest";

import {
  DEFAULT_LOCALE,
  languageTag,
  LOCALES,
  MONTENEGRIN,
  parseLocale,
} from "./locale";

describe("the interface language", () => {
  it("is Montenegrin unless English was chosen", () => {
    expect(LOCALES).toEqual(["me", "en"]);
    expect(DEFAULT_LOCALE).toBe("me");
  });

  it.each([
    ["me", "me"],
    ["en", "en"],
    [undefined, "me"],
    ["", "me"],
    ["EN", "me"],
    ["de", "me"],
    ["sr-Latn-ME", "me"],
  ])("reads the cookie value %j as %j", (value, expected) => {
    expect(parseLocale(value)).toBe(expected);
  });

  // `me` is a storage code, not a language tag: Intl reads it as English
  // (ADR 0011), so every `lang` and Intl call gets the tag.
  it("maps each code to its language tag", () => {
    expect(languageTag("me")).toBe(MONTENEGRIN);
    expect(languageTag("en")).toBe("en");
  });

  it("gives Montenegrin plurals their few form through the tag", () => {
    const rules = new Intl.PluralRules(languageTag("me"));

    expect([1, 2, 5, 21].map((count) => rules.select(count))).toEqual([
      "one",
      "few",
      "other",
      "one",
    ]);
  });
});
