import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { PRIVACY_POLICY_VERSION } from "./policy";

describe("PRIVACY_POLICY_VERSION", () => {
  it("is a date, the day the text takes effect (ADR 0008)", () => {
    expect(PRIVACY_POLICY_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  // policy-text imports the texts by their file names. With one version's
  // files, named by the version, the page cannot show one text under another's
  // version, nor a new Montenegrin text beside an old English one (#325).
  it("names the policy texts the app ships, in Montenegrin and English", () => {
    const content = fileURLToPath(new URL("../content", import.meta.url));

    expect(readdirSync(content).sort()).toEqual([
      `${PRIVACY_POLICY_VERSION}.en.mdx`,
      `${PRIVACY_POLICY_VERSION}.mdx`,
    ]);
  });
});
