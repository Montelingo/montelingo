import { describe, expect, it } from "vitest";

import { tabFor } from "./tabs";

describe("tabFor", () => {
  it.each([
    ["/play", "map"],
    ["/play/", "map"],
    ["/play/coast", "map"],
    ["/play/central", "map"],
    ["/play/north/", "map"],
    ["/play/words", "words"],
    ["/play/prizes", "prizes"],
    ["/play/me", "me"],
  ] as const)("puts %s under the %s tab", (pathname, tab) => {
    expect(tabFor(pathname)).toBe(tab);
  });

  it.each([
    "/play/coast/budva",
    "/play/coast/budva/budva-beach",
    "/play/coast/budva/budva-beach/memory",
    "/play/words/memory",
    "/play/me/players",
    "/play/me/grown-ups",
    "/play/welcome",
    "/play/offline",
    "/play/atlantis",
    "/play/toString",
    "/",
    "/account",
  ])("gives %s no bottom nav", (pathname) => {
    expect(tabFor(pathname)).toBeNull();
  });

  it("gives no tab before the URL is known", () => {
    expect(tabFor(null)).toBeNull();
  });
});
