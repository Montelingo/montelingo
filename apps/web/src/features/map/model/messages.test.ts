import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import { MESSAGES } from "@/i18n/messages";
import { type Locale, languageTag } from "@/lib/locale";

// The map's catalog messages, as text (the names' <word> tags dropped).
function mapT(locale: Locale) {
  const t = createTranslator({
    locale: languageTag(locale),
    messages: MESSAGES[locale],
    namespace: "map",
  });
  const word = (text: string) => text;
  return {
    road: (id: string, name: string) =>
      t.markup("lockedRoad", { id, name, word }),
    finish: (id: string, name: string) =>
      t.markup("finishFirst", { id, name, word }),
    placesDone: (completed: number, total: number) =>
      t("placesDone", { completed, total }),
    wordCount: (count: number) => t("wordCount", { count }),
    hiddenStickers: (count: number) => t("prizes.hidden", { count }),
  };
}

describe("a locked place's message (#373)", () => {
  const me = mapT("me");

  it("says the road is not open, and which place to finish first", () => {
    expect(me.road("kotor", "Kotor")).toBe("Put za Kotor još nije otvoren.");
    expect(me.finish("budva", "Budva")).toBe("Prvo završi Budvu.");
  });

  // An ICU select on the content id: Montenegrin grammar, not the name.
  it("puts a name in the accusative, as after “za” and “završi”", () => {
    expect(me.road("central", "Centralna Crna Gora")).toBe(
      "Put za Centralnu Crnu Goru još nije otvoren.",
    );
    expect(me.road("coast", "Obala")).toBe("Put za Obalu još nije otvoren.");
    expect(me.road("podgorica", "Podgorica")).toBe(
      "Put za Podgoricu još nije otvoren.",
    );
  });

  it("keeps a name whose accusative is the same, or that it does not know", () => {
    expect(me.road("pljevlja", "Pljevlja")).toBe(
      "Put za Pljevlja još nije otvoren.",
    );
    expect(me.road("atlantis", "Atlantida")).toBe(
      "Put za Atlantida još nije otvoren.",
    );
  });

  it("keeps the name as it is in English", () => {
    const en = mapT("en");
    expect(en.road("central", "Centralna Crna Gora")).toBe(
      "The road to Centralna Crna Gora isn’t open yet.",
    );
    expect(en.finish("budva", "Budva")).toBe("First finish Budva.");
  });
});

describe("a region's places done", () => {
  it("counts them in each language", () => {
    expect(mapT("me").placesDone(2, 6)).toBe("2 od 6 mjesta");
    expect(mapT("en").placesDone(2, 6)).toBe("2 of 6 places");
    expect(mapT("en").placesDone(0, 1)).toBe("0 of 1 place");
  });
});

describe("a chapter's word count (ICU plurals)", () => {
  it.each([
    [1, "1 riječ"],
    [2, "2 riječi"],
    [5, "5 riječi"],
    [11, "11 riječi"],
    [21, "21 riječ"],
    [22, "22 riječi"],
    [101, "101 riječ"],
    [111, "111 riječi"],
  ])("counts %i words in Montenegrin", (count, text) => {
    expect(mapT("me").wordCount(count)).toBe(text);
  });

  it("counts them in English", () => {
    expect(mapT("en").wordCount(1)).toBe("1 word");
    expect(mapT("en").wordCount(10)).toBe("10 words");
  });
});

describe("the stickers a locked region hides (ICU plurals)", () => {
  it.each([
    [1, "1 naljepnica se krije u oblacima"],
    [2, "2 naljepnice se kriju u oblacima"],
    [4, "4 naljepnice se kriju u oblacima"],
    [5, "5 naljepnica se krije u oblacima"],
    [11, "11 naljepnica se krije u oblacima"],
    [12, "12 naljepnica se krije u oblacima"],
    [21, "21 naljepnica se krije u oblacima"],
    [22, "22 naljepnice se kriju u oblacima"],
  ])("says %i stickers in Montenegrin", (count, text) => {
    expect(mapT("me").hiddenStickers(count)).toBe(text);
  });

  it("says them in English", () => {
    expect(mapT("en").hiddenStickers(1)).toBe(
      "1 sticker is hiding in the clouds",
    );
    expect(mapT("en").hiddenStickers(6)).toBe(
      "6 stickers are hiding in the clouds",
    );
  });
});
