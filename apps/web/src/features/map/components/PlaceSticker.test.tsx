import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { mapArtUrl } from "../model/map-art";
import { MAP_GEOMETRY } from "../model/map-geometry";
import { hasPlaceSticker, PlaceStickerArt } from "./PlaceSticker";

describe("PlaceStickerArt", () => {
  it("shows each place's own building alone, no map around it", () => {
    for (const id of Object.keys(MAP_GEOMETRY.locations)) {
      const { container, unmount } = render(<PlaceStickerArt placeId={id} />);

      expect(
        [...container.querySelectorAll("image")].map((image) =>
          image.getAttribute("href"),
        ),
        id,
      ).toEqual([mapArtUrl(`places/${id}.svg`)]);
      unmount();
    }
  });

  it("frames the building's own box, its foot on the frame's bottom", () => {
    const { spot } = MAP_GEOMETRY.locations.kotor;
    const { container } = render(<PlaceStickerArt placeId="kotor" />);
    const frame = container.querySelector("svg svg");
    const [x = NaN, y = NaN, side = NaN] = (
      frame?.getAttribute("viewBox") ?? ""
    )
      .split(" ")
      .map(Number);

    expect(side).toBeCloseTo(Math.max(spot.width, spot.height));
    expect(x + side / 2).toBeCloseTo(spot.x + spot.width / 2);
    expect(y + side).toBeCloseTo(spot.y + spot.height);
  });

  it("lets the building's outline and shadow reach past the frame", () => {
    const { container } = render(<PlaceStickerArt placeId="kotor" />);

    expect(container.querySelector("svg svg")).toHaveAttribute(
      "overflow",
      "visible",
    );
  });

  it("is a picture only, hidden from screen readers", () => {
    const { container } = render(<PlaceStickerArt placeId="kotor" />);

    expect(container.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("draws nothing for a place the map does not know", () => {
    const { container } = render(<PlaceStickerArt placeId="nowhere" />);

    expect(container.querySelector("svg")).toBeNull();
  });

  it("does not take an object's inherited keys for places", () => {
    expect(hasPlaceSticker("kotor")).toBe(true);
    expect(hasPlaceSticker("nowhere")).toBe(false);
    expect(hasPlaceSticker("constructor")).toBe(false);

    const { container } = render(<PlaceStickerArt placeId="constructor" />);
    expect(container.querySelector("svg")).toBeNull();
  });
});
