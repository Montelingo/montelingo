import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { mapArtUrl } from "../model/map-art";
import { MAP_GEOMETRY } from "../model/map-geometry";
import { PlaceCloseUp, PlaceStickerArt } from "./PlaceCloseUp";

function viewBoxOf(container: HTMLElement) {
  const [x = NaN, y = NaN, width = NaN, height = NaN] = (
    container.querySelector("svg")?.getAttribute("viewBox") ?? ""
  )
    .split(" ")
    .map(Number);
  return { x, y, width, height };
}

function contains(
  box: { x: number; y: number; width: number; height: number },
  px: number,
  py: number,
) {
  return (
    px > box.x &&
    px < box.x + box.width &&
    py > box.y &&
    py < box.y + box.height
  );
}

describe("PlaceCloseUp", () => {
  it("shows every place's own building, alone, on its very spot", () => {
    for (const [id, { spot, dot }] of Object.entries(MAP_GEOMETRY.locations)) {
      const { container } = render(
        <PlaceCloseUp placeId={id} width={220} height={111} />,
      );
      const box = viewBoxOf(container);

      expect(contains(box, dot.cx, dot.cy - 1), `${id}'s spot`).toBe(true);
      expect(box.x + box.width / 2, id).toBeCloseTo(spot.x + spot.width / 2);
      expect(box.y + box.height / 2, id).toBeCloseTo(spot.y + spot.height / 2);
      expect(
        [...container.querySelectorAll("image")].map((image) =>
          image.getAttribute("href"),
        ),
        id,
      ).toEqual([mapArtUrl("base.svg"), mapArtUrl(`places/${id}.svg`)]);
    }
  });

  it("centres a sticker on the place's own building", () => {
    const { spot } = MAP_GEOMETRY.locations.kotor;
    const { container } = render(<PlaceStickerArt placeId="kotor" />);
    const box = viewBoxOf(container);

    expect(box.x + box.width / 2).toBeCloseTo(spot.x + spot.width / 2);
    expect(box.y + box.height / 2).toBeCloseTo(spot.y + spot.height / 2);
  });

  it("draws nothing for a place the map does not know", () => {
    const { container } = render(
      <PlaceCloseUp placeId="nowhere" width={220} height={111} />,
    );

    expect(container.querySelector("svg")).toBeNull();
  });
});
