import { describe, expect, it } from "vitest";

import { unsentResultsMessage } from "./unsent-message";

describe("unsentResultsMessage", () => {
  it.each([1, 21, 101])("says %i rezultat", (count) => {
    expect(unsentResultsMessage(count)).toBe(
      `Još ${count} rezultat nije sačuvan. Ako se sada odjaviš, biće izgubljen.`,
    );
  });

  it.each([2, 4, 22, 34])("says %i rezultata nisu", (count) => {
    expect(unsentResultsMessage(count)).toBe(
      `Još ${count} rezultata nisu sačuvana. Ako se sada odjaviš, biće izgubljena.`,
    );
  });

  it.each([5, 11, 12, 14, 20, 111])("says %i rezultata nije", (count) => {
    expect(unsentResultsMessage(count)).toBe(
      `Još ${count} rezultata nije sačuvano. Ako se sada odjaviš, biće izgubljeno.`,
    );
  });
});
