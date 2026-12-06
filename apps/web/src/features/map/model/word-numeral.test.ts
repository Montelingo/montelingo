import { describe, expect, it } from "vitest";

import { wordNumeral } from "./content";

describe("wordNumeral (#374)", () => {
  it("gives the counting words, jedan (281) to deset (290), their numerals", () => {
    const numerals = Array.from({ length: 10 }, (_, index) =>
      wordNumeral(281 + index),
    );

    expect(numerals).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "10",
    ]);
  });

  it("gives every other word none, so it shows its picture", () => {
    expect(wordNumeral(1)).toBeNull();
    expect(wordNumeral(280)).toBeNull();
    expect(wordNumeral(291)).toBeNull();
    expect(wordNumeral(300)).toBeNull();
  });

  it("gives none to a word whose number is not known", () => {
    expect(wordNumeral(null)).toBeNull();
  });
});
