import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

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
  it("shows every place's building and very spot when centred on the place", () => {
    for (const [id, { art, dot }] of Object.entries(MAP_GEOMETRY.locations)) {
      const { container } = render(
        <PlaceCloseUp placeId={id} width={220} height={111} centre="place" />,
      );
      const box = viewBoxOf(container);

      expect(contains(box, dot.cx, dot.cy), `${id}'s spot`).toBe(true);
      expect(
        contains(box, art.x + art.width / 2, art.y + art.height / 2),
        `${id}'s building`,
      ).toBe(true);
    }
  });

  it("centres a place with no building of its own (Tivat) on its spot", () => {
    const { dot } = MAP_GEOMETRY.locations.tivat;
    const { container } = render(
      <PlaceCloseUp placeId="tivat" width={220} height={111} centre="place" />,
    );
    const box = viewBoxOf(container);

    expect(box.x + box.width / 2).toBeCloseTo(dot.cx);
    expect(box.y + box.height / 2).toBeCloseTo(dot.cy);
  });

  it("centres a sticker on the place's building", () => {
    const { art } = MAP_GEOMETRY.locations.kotor;
    const { container } = render(<PlaceStickerArt placeId="kotor" />);
    const box = viewBoxOf(container);

    expect(box.x + box.width / 2).toBeCloseTo(art.x + art.width / 2);
    expect(box.y + box.height / 2).toBeCloseTo(art.y + art.height / 2);
  });

  it("draws nothing for a place the map does not know", () => {
    const { container } = render(
      <PlaceCloseUp placeId="nowhere" width={220} height={111} />,
    );

    expect(container.querySelector("svg")).toBeNull();
  });
});
