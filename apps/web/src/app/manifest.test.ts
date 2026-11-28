import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import manifest from "./manifest";

const PUBLIC_DIR = fileURLToPath(new URL("../../public", import.meta.url));

describe("manifest", () => {
  it("opens the map full screen, like an app", () => {
    const { start_url, scope, display, name, lang } = manifest();

    expect(name).toBe("Montelingo");
    expect(lang).toBe("sr-ME");
    expect(start_url).toBe("/play");
    expect(scope).toBe("/");
    expect(display).toBe("standalone");
  });

  it("uses the kid screens' cream for the splash and the bar", () => {
    const { background_color, theme_color } = manifest();

    expect(background_color).toBe("#FFF7E6");
    expect(theme_color).toBe("#FFF7E6");
  });

  it("has 192 and 512 px icons and a maskable one", () => {
    const icons = manifest().icons ?? [];

    const plain = icons.filter(({ purpose }) => purpose === undefined);
    expect(plain.map(({ sizes }) => sizes)).toEqual(["192x192", "512x512"]);
    expect(icons).toContainEqual(
      expect.objectContaining({ sizes: "512x512", purpose: "maskable" }),
    );
  });

  it("points only at icons that exist", () => {
    for (const { src } of manifest().icons ?? []) {
      expect(existsSync(`${PUBLIC_DIR}${src}`), src).toBe(true);
    }
  });
});
