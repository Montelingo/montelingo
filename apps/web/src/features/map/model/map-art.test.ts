import { describe, expect, it } from "vitest";

import { mapArtUrl } from "./map-art";
import { MAP_GEOMETRY } from "./map-geometry";

describe("mapArtUrl", () => {
  it("versions a map file's URL with its hash", () => {
    expect(mapArtUrl("base.svg")).toBe(
      `/maps/base.svg?v=${MAP_GEOMETRY.files["base.svg"]}`,
    );
    expect(mapArtUrl("places/kotor.svg")).toBe(
      `/maps/places/kotor.svg?v=${MAP_GEOMETRY.files["places/kotor.svg"]}`,
    );
  });

  it("knows every region's art and every place's close-up", () => {
    const files = Object.keys(MAP_GEOMETRY.files);
    for (const region of Object.keys(MAP_GEOMETRY.regions)) {
      for (const kind of ["fog", "decorations", "places"]) {
        expect(files).toContain(`${kind}-${region}.svg`);
      }
    }
    for (const place of Object.keys(MAP_GEOMETRY.locations)) {
      expect(files).toContain(`places/${place}.svg`);
    }
  });

  it("leaves a file it does not know unversioned", () => {
    expect(mapArtUrl("missing.svg")).toBe("/maps/missing.svg");
  });
});
