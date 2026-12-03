import { describe, expect, it } from "vitest";

import {
  FINISH_FIRST_HINT,
  LOCKED_ROAD_MESSAGE,
  lockedMessage,
} from "./locked-message";

const BUDVA = { id: "budva", name: "Budva" };
const KOTOR = { id: "kotor", name: "Kotor" };

describe("lockedMessage", () => {
  it("says the road to the place is not open, and which place to finish first", () => {
    expect(lockedMessage(KOTOR, BUDVA)).toBe(
      "Put za Kotor još nije otvoren. Prvo završi Budvu.",
    );
  });

  it("puts a place's name in the accusative, as after “za”", () => {
    expect(
      lockedMessage({ id: "central", name: "Centralna Crna Gora" }, null),
    ).toBe("Put za Centralnu Crnu Goru još nije otvoren.");
    expect(lockedMessage({ id: "coast", name: "Obala" }, null)).toBe(
      "Put za Obalu još nije otvoren.",
    );
    expect(lockedMessage({ id: "podgorica", name: "Podgorica" }, KOTOR)).toBe(
      "Put za Podgoricu još nije otvoren. Prvo završi Kotor.",
    );
  });

  it("keeps a name whose accusative is the same, or that it does not know", () => {
    expect(lockedMessage({ id: "pljevlja", name: "Pljevlja" }, null)).toBe(
      "Put za Pljevlja još nije otvoren.",
    );
    expect(lockedMessage({ id: "atlantis", name: "Atlantida" }, null)).toBe(
      "Put za Atlantida još nije otvoren.",
    );
  });

  it("gives no hint without a next place", () => {
    expect(lockedMessage(KOTOR, null)).toBe("Put za Kotor još nije otvoren.");
  });

  it("keeps the copy in constants, with {place} for the catalogs (#320)", () => {
    expect(LOCKED_ROAD_MESSAGE).toBe("Put za {place} još nije otvoren.");
    expect(FINISH_FIRST_HINT).toBe("Prvo završi {place}.");
  });
});
