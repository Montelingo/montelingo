import { createTranslator, IntlErrorCode } from "next-intl";
import { describe, expect, it } from "vitest";

import { languageTag, type Locale } from "@/lib/locale";

import en from "../../messages/en.json";
import me from "../../messages/me.json";
import { MESSAGES as CATALOGS } from "./messages";

// Every key path to a message, such as "home.signedOut.title".
function keysOf(messages: object, prefix = ""): string[] {
  return Object.entries(messages).flatMap(([key, value]) =>
    typeof value === "string"
      ? [`${prefix}${key}`]
      : keysOf(value as object, `${prefix}${key}.`),
  );
}

// The messages of a catalog that do not parse as ICU.
function invalidMessages(locale: Locale, messages: object): string[] {
  const invalid: string[] = [];
  const t = createTranslator({
    locale: languageTag(locale),
    messages,
    // A message with placeholders fails to format without values; only a
    // message that does not parse is a broken catalog.
    onError: (error) => {
      if (error.code === IntlErrorCode.INVALID_MESSAGE) {
        invalid.push(error.message);
      }
    },
    getMessageFallback: ({ key }) => key,
  });
  for (const key of keysOf(messages)) {
    // @ts-expect-error -- any key of any catalog, not one typed key.
    t(key);
  }
  return invalid;
}

describe("the message catalogs", () => {
  it("have the same keys in both languages", () => {
    expect(keysOf(en).sort()).toEqual(keysOf(me).sort());
  });

  it("have no empty message", () => {
    for (const messages of Object.values(CATALOGS)) {
      const empty = keysOf(messages).filter(
        (key) =>
          String(
            key
              .split(".")
              .reduce<unknown>(
                (node, part) => (node as Record<string, unknown>)[part],
                messages,
              ),
          ).trim() === "",
      );
      expect(empty).toEqual([]);
    }
  });

  it.each(Object.keys(CATALOGS) as Locale[])(
    "parse as ICU messages in %s",
    (locale) => {
      expect(invalidMessages(locale, CATALOGS[locale])).toEqual([]);
    },
  );

  it("would catch a message that does not parse", () => {
    const broken = { count: "{count, plural, one {# riječ}" };

    expect(invalidMessages("me", broken)).toHaveLength(1);
  });
});
