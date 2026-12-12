import { describe, expect, it } from "vitest";

import { earlBox, earlSpot, earlToward } from "./earl";
import { MAP_GEOMETRY } from "./map-geometry";
import { dotReach, markerReach, regionLabel } from "./map-marks";
import type { MapElementState } from "./map-state";
import { type Box, markerBox } from "./map-view";

type LocationId = keyof typeof MAP_GEOMETRY.locations;
type RegionId = keyof typeof MAP_GEOMETRY.regions;
const LOCATION_IDS = Object.keys(MAP_GEOMETRY.locations) as LocationId[];
const REGION_IDS = Object.keys(MAP_GEOMETRY.regions) as RegionId[];
const REGION_NAMES: Record<RegionId, string> = {
  coast: "Obala",
  central: "Centralna Crna Gora",
  north: "Sjever i planine",
};

function placesWithNext(nextId: string | null) {
  return LOCATION_IDS.map((id) => ({
    id,
    regionId: MAP_GEOMETRY.locations[id].regionId,
    isNext: id === nextId,
  }));
}

// The regions with these states: in progress shows the longest label (its
// count under its name), locked a lock before its name and fog over its towns.
function regionsWith(state: (id: RegionId) => MapElementState) {
  return REGION_IDS.map((id) => ({
    id,
    name: REGION_NAMES[id],
    state: state(id),
    completedCount: 3,
    placeCount: 6,
  }));
}

type Regions = ReturnType<typeof regionsWith>;

const ALL_IN_PROGRESS = () => regionsWith(() => "in-progress");
// Only the next place's region open, the others locked.
const ONLY_OPEN = (regionId: string) =>
  regionsWith((id) => (id === regionId ? "in-progress" : "locked"));

function spotFor(
  regions: Regions,
  nextId: string,
  focusRegionId: string | null,
) {
  const spot = earlSpot(regions, placesWithNext(nextId), focusRegionId);
  if (spot === null) {
    throw new Error(`No spot for Earl with ${nextId} next`);
  }
  return spot;
}

// A zoomed place's building, name and badge (its next-place ring included),
// what Earl stands beside.
function placeBox(id: LocationId): Box {
  const { card, marker } = MAP_GEOMETRY.locations[id];
  const ring = markerBox({ ...marker, r: markerReach(marker.r, true) });
  const left = Math.min(card.x, ring.x);
  const top = Math.min(card.y, ring.y);
  return {
    x: left,
    y: top,
    width: Math.max(card.x + card.width, ring.x + ring.width) - left,
    height: Math.max(card.y + card.height, ring.y + ring.height) - top,
  };
}

function overlaps(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

// What the map draws on a view, as MontenegroMap draws it. In the zoomed
// region: every town's name and building, and its marker (the next one's
// with its ring). Elsewhere: an open region's towns' dots (the next one's
// with its ring), and every region's name but the zoomed one's.
function drawnBoxes(
  regions: Regions,
  focusRegionId: string | null,
  nextId: string,
): Box[] {
  const open = new Set(
    regions.filter(({ state }) => state !== "locked").map(({ id }) => id),
  );
  const towns = LOCATION_IDS.flatMap((id) => {
    const { regionId, dot, marker, card } = MAP_GEOMETRY.locations[id];
    const isNext = id === nextId;
    if (regionId === focusRegionId) {
      return [card, markerBox({ ...marker, r: markerReach(marker.r, isNext) })];
    }
    return open.has(regionId)
      ? [markerBox({ ...dot, r: dotReach(isNext) })]
      : [];
  });
  const scale =
    focusRegionId === null
      ? 1
      : MAP_GEOMETRY.regions[focusRegionId as RegionId].scale;
  const names = regions
    .filter(({ id }) => id !== focusRegionId)
    .map(
      (region) =>
        regionLabel(region, MAP_GEOMETRY.regions[region.id].name, scale).box,
    );
  return [...towns, ...names];
}

describe("earlSpot", () => {
  it("leaves Earl out when there is no next place", () => {
    expect(earlSpot(ALL_IN_PROGRESS(), placesWithNext(null), null)).toBeNull();
    expect(
      earlSpot(ALL_IN_PROGRESS(), placesWithNext(null), "coast"),
    ).toBeNull();
  });

  describe.each(LOCATION_IDS)("with %s next", (nextId) => {
    const { regionId, dot } = MAP_GEOMETRY.locations[nextId];

    describe.each([
      ["every region in progress", ALL_IN_PROGRESS],
      ["only its region open", () => ONLY_OPEN(regionId)],
    ])("and %s", (_, regionsFor) => {
      it.each([null, ...REGION_IDS])(
        "keeps Earl clear of all the map draws (view %s)",
        (focusRegionId) => {
          const regions = regionsFor();
          const box = earlBox(spotFor(regions, nextId, focusRegionId));
          for (const drawn of drawnBoxes(regions, focusRegionId, nextId)) {
            expect(overlaps(box, drawn)).toBe(false);
          }
        },
      );
    });

    it("stands Earl beside its dot", () => {
      const spot = spotFor(ALL_IN_PROGRESS(), nextId, null);
      expect(Math.hypot(spot.cx - dot.cx, spot.cy - dot.cy)).toBeLessThan(
        spot.height * 2,
      );
    });

    it("zoomed in, stands Earl beside its building, name and badge", () => {
      const spot = spotFor(ALL_IN_PROGRESS(), nextId, regionId);
      const place = placeBox(nextId);
      const earl = earlBox(spot);
      // The gap between his box and the place's, across and down.
      const gapX = Math.max(
        place.x - (earl.x + earl.width),
        earl.x - (place.x + place.width),
        0,
      );
      const gapY = Math.max(
        place.y - (earl.y + earl.height),
        earl.y - (place.y + place.height),
        0,
      );
      expect(Math.hypot(gapX, gapY)).toBeLessThan(spot.height);
    });
  });
});

describe("earlToward", () => {
  it("points from Earl to the next place in its region, on either side", () => {
    const places = placesWithNext("kotor");
    const place = placeBox("kotor");
    const centre = {
      cx: place.x + place.width / 2,
      cy: place.y + place.height / 2,
    };
    const left = { cx: centre.cx - 30, cy: centre.cy, height: 40 };
    const right = { cx: centre.cx + 30, cy: centre.cy, height: 40 };
    expect(earlToward(left, places, "coast")).toEqual({ x: 1, y: 0 });
    expect(earlToward(right, places, "coast")).toEqual({ x: -1, y: 0 });
  });

  it("points to the next place's dot outside its region, as a unit vector", () => {
    const places = placesWithNext("kotor");
    const { dot } = MAP_GEOMETRY.locations.kotor;
    const toward = earlToward(
      { cx: dot.cx - 3, cy: dot.cy - 4, height: 40 },
      places,
      null,
    );
    expect(toward.x).toBeCloseTo(0.6);
    expect(toward.y).toBeCloseTo(0.8);
  });

  it("faces right when there is no next place", () => {
    expect(
      earlToward({ cx: 0, cy: 0, height: 40 }, placesWithNext(null), null),
    ).toEqual({ x: 1, y: 0 });
  });
});
