// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { writeLocaleCookie } from "./locale-cookie";

afterEach(() => {
  document.cookie = "NEXT_LOCALE=; Path=/; Max-Age=0";
});

describe("writeLocaleCookie", () => {
  it("keeps the interface language in NEXT_LOCALE, replacing the last one", () => {
    writeLocaleCookie("en");
    expect(document.cookie).toBe("NEXT_LOCALE=en");

    writeLocaleCookie("me");
    expect(document.cookie).toBe("NEXT_LOCALE=me");
  });
});
