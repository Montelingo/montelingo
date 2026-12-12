import { describe, expect, it } from "vitest";

import {
  allOpenProgress,
  makeLocation,
  newAccountProgress,
  seedRegionDetails,
} from "../test-fixtures";
import { MAP_GEOMETRY } from "./map-geometry";
import {
  type Box,
  currentRegion,
  isFogged,
  levelCardHref,
  mapViewBox,
  markerBox,
  toMapData,
} from "./map-view";
import type { ProgressResult } from "./progress";

describe("toMapData", () => {
  it("gives a new account the coast open, Budva next and the rest locked", () => {
    const { regions, places } = toMapData(
      seedRegionDetails(),
      newAccountProgress(),
    );

    expect(regions.map(({ id, state }) => [id, state])).toEqual([
      ["coast", "available"],
      ["central", "locked"],
      ["north", "locked"],
    ]);
    expect(places.filter(({ isNext }) => isNext).map(({ id }) => id)).toEqual([
      "budva",
    ]);
    expect(places.find(({ id }) => id === "kotor")?.state).toBe("locked");
  });

  it("numbers places within their region, in content order", () => {
    const { places } = toMapData(seedRegionDetails(), newAccountProgress());

    expect(
      places
        .filter(({ regionId }) => regionId === "central")
        .map(({ id, order }) => [id, order]),
    ).toEqual([
      ["podgorica", 1],
      ["cetinje", 2],
      ["niksic", 3],
      ["danilovgrad", 4],
      ["skadar-lake", 5],
    ]);
  });

  it("links each region to its screen and each place to its own", () => {
    const { regions, places } = toMapData(
      seedRegionDetails(),
      newAccountProgress(),
    );

    expect(regions[0]?.href).toBe("/play/coast");
    expect(places.find(({ id }) => id === "budva")?.href).toBe(
      "/play/coast/budva",
    );
  });

  it("counts each region's completed places out of all of them", () => {
    const open = allOpenProgress();
    const progress: ProgressResult =
      open.status === "ready"
        ? {
            status: "ready",
            progress: {
              ...open.progress,
              locations: open.progress.locations.map((entry) =>
                entry.id === "budva"
                  ? { ...entry, state: "completed" as const }
                  : entry,
              ),
            },
          }
        : open;

    const coast = toMapData(seedRegionDetails(), progress).regions[0];

    expect([coast?.completedCount, coast?.placeCount]).toEqual([1, 6]);
  });

  it("gives each place the server's stars, and the total", () => {
    const progress = newAccountProgress();
    if (progress.status !== "ready") throw new Error("expected ready");
    const { places, stars } = toMapData(seedRegionDetails(), {
      status: "ready",
      progress: {
        ...progress.progress,
        locations: progress.progress.locations.map((location) =>
          location.id === "budva" ? { ...location, stars: 2 } : location,
        ),
        counts: { ...progress.progress.counts, stars: 2 },
      },
    });

    expect(places.find(({ id }) => id === "budva")?.stars).toBe(2);
    expect(places.find(({ id }) => id === "kotor")?.stars).toBe(0);
    expect(stars).toBe(2);
  });

  it("knows no place's stars, nor the totals, when progress failed", () => {
    const { places, stars, hearts } = toMapData(seedRegionDetails(), {
      status: "error",
    });

    expect(places.every((place) => place.stars === null)).toBe(true);
    expect(stars).toBeNull();
    expect(hearts).toBeNull();
  });

  it("keeps the server's hearts (ADR 0009)", () => {
    const progress = newAccountProgress();
    if (progress.status !== "ready") throw new Error("expected ready");
    const { hearts } = toMapData(seedRegionDetails(), {
      status: "ready",
      progress: {
        ...progress.progress,
        counts: { ...progress.progress.counts, hearts: 4 },
      },
    });

    expect(hearts).toBe(4);
  });

  it("knows no stars for a place progress has no entry for", () => {
    const progress = newAccountProgress();
    if (progress.status !== "ready") throw new Error("expected ready");
    const { places } = toMapData(seedRegionDetails(), {
      status: "ready",
      progress: {
        ...progress.progress,
        locations: progress.progress.locations.filter(
          ({ id }) => id !== "kotor",
        ),
      },
    });

    expect(places.find(({ id }) => id === "kotor")?.stars).toBeNull();
  });

  it("puts every place in the error state when progress failed", () => {
    const { regions, places } = toMapData(seedRegionDetails(), {
      status: "error",
    });

    expect(new Set([...regions, ...places].map(({ state }) => state))).toEqual(
      new Set(["error"]),
    );
    expect(places.some(({ isNext }) => isNext)).toBe(false);
  });

  it("leaves out a place the map has no art for", () => {
    const details = seedRegionDetails().map((region) =>
      region.id === "coast"
        ? {
            ...region,
            locations: [
              ...region.locations,
              makeLocation({ id: "perast", name: "Perast", regionId: "coast" }),
            ],
          }
        : region,
    );

    const { places } = toMapData(details, allOpenProgress());

    expect(places.map(({ id }) => id)).not.toContain("perast");
  });
});

describe("mapViewBox", () => {
  it("shows the whole country without a region", () => {
    expect(mapViewBox(null)).toEqual(MAP_GEOMETRY.focus);
  });

  it("zooms to a region as the build script framed it", () => {
    expect(mapViewBox("coast")).toEqual(MAP_GEOMETRY.regions.coast.focus);
  });

  it("shows the whole country for a region it does not know", () => {
    expect(mapViewBox("atlantis")).toEqual(mapViewBox(null));
  });

  it("frames every place of a region, marker and name", () => {
    for (const { regionId, marker, label } of Object.values(
      MAP_GEOMETRY.locations,
    )) {
      const view = mapViewBox(regionId);
      expect(marker.cx - marker.r).toBeGreaterThanOrEqual(view.x);
      expect(marker.cy - marker.r).toBeGreaterThanOrEqual(view.y);
      expect(label.cx).toBeLessThanOrEqual(view.x + view.width);
      expect(label.cy + label.height / 2).toBeLessThanOrEqual(
        view.y + view.height,
      );
    }
  });
});

describe("MAP_GEOMETRY", () => {
  const overlaps = (a: Box, b: Box) =>
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0 &&
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0;
  const labelBox = ({
    cx,
    cy,
    width,
    height,
  }: {
    cx: number;
    cy: number;
    width: number;
    height: number;
  }): Box => ({ x: cx - width / 2, y: cy - height / 2, width, height });
  // The whole-map dot as MontenegroMap's PlaceDot draws it: a disc of
  // radius 9 and half its 3-wide outline.
  const DOT_RADIUS = 10.5;
  const places = Object.entries(MAP_GEOMETRY.locations);

  // Every place is laid out alike (#409), where its town is, and nothing
  // moves to make room: no name covers another, nor any building another.
  // The lock badges, on the names' right ends, may graze a neighbour in the
  // crowded Bay of Kotor.
  it("never covers a place's name or building with another place's", () => {
    for (const [id, a] of places) {
      for (const [otherId, b] of places) {
        if (otherId === id || b.regionId !== a.regionId) {
          continue;
        }
        expect(
          overlaps(labelBox(a.label), labelBox(b.label)),
          `${id}'s name covers ${otherId}'s`,
        ).toBe(false);
        expect(
          overlaps(a.art, b.art),
          `${id}'s building covers ${otherId}'s`,
        ).toBe(false);
      }
    }
  });

  it("never covers another region's town dot, which shows zoomed in", () => {
    for (const [id, a] of places) {
      for (const [otherId, b] of places) {
        if (b.regionId === a.regionId) {
          continue;
        }
        expect(
          overlaps(a.card, markerBox({ ...b.dot, r: DOT_RADIUS })),
          `${id} covers ${otherId}'s dot`,
        ).toBe(false);
      }
    }
  });

  it("centres each place's name on its town's very spot", () => {
    for (const [id, { dot, label }] of places) {
      if (id === "tivat") {
        continue;
      }
      expect([label.cx, label.cy], id).toEqual([dot.cx, dot.cy]);
    }
  });

  it("puts Tivat's dot on its shore, its yacht and name out in its bay", () => {
    const { dot, label } = MAP_GEOMETRY.locations.tivat;
    // build_map.py's ON_THE_WATER: west of the town and further down the bay.
    expect(label.cx).toBeLessThan(dot.cx);
    expect(label.cy).toBeGreaterThan(dot.cy);
  });

  it("stands each building on its own name, its foot a little way behind it", () => {
    // build_map.py's NAME_OVER_BUILDING.
    const NAME_OVER_BUILDING = 0.4;
    for (const [id, { art, label }] of places) {
      expect(art.x + art.width / 2, id).toBeCloseTo(label.cx, 1);
      const nameTop = label.cy - label.height / 2;
      expect(art.y + art.height, id).toBeCloseTo(
        nameTop + label.height * NAME_OVER_BUILDING,
        1,
      );
    }
  });

  it("centres each place's badge under its name, on the pill's lower edge", () => {
    for (const [id, { marker, label }] of places) {
      const bottom = label.cy + label.height / 2;
      expect(marker.cx, id).toBe(label.cx);
      expect(marker.cy, id).toBeGreaterThan(bottom);
      // Over the pill's lower rim, clear of the name's letters (its baseline).
      expect(marker.cy - marker.r, id).toBeLessThan(bottom);
      expect(marker.cy - marker.r, id).toBeGreaterThan(
        label.cy + label.fontSize * 0.36,
      );
    }
  });

  it("stands each place's own building where it stands on the map, for its card", () => {
    for (const [id, { spot, art }] of places) {
      expect(spot.x + spot.width / 2, id).toBeCloseTo(art.x + art.width / 2, 1);
      expect(spot.y + spot.height, id).toBeCloseTo(art.y + art.height, 1);
      expect([spot.width, spot.height], id).toEqual([art.width, art.height]);
    }
  });

  it("draws every building the same size on screen, or as tall as any may be", () => {
    // build_map.py's BUILDING_SIDE and BUILDING_LONGEST_SIDE.
    const SIDE = 52;
    const LONGEST_SIDE = 72;
    for (const [id, { art, regionId }] of places) {
      const scale = MAP_GEOMETRY.regions[regionId]?.scale ?? NaN;
      const side = Math.sqrt(art.width * art.height) / scale;
      const longest = Math.max(art.width, art.height) / scale;
      // Within 1%: the region's scale is rounded to two places.
      expect(longest, id).toBeLessThanOrEqual(LONGEST_SIDE * 1.01);
      if (longest < LONGEST_SIDE - 0.5) {
        expect(side, id).toBeCloseTo(SIDE, 0);
      }
    }
  });
});

describe("currentRegion", () => {
  const { regions, places } = toMapData(
    seedRegionDetails(),
    newAccountProgress(),
  );

  it("is the zoomed region", () => {
    expect(currentRegion(regions, places, "central")?.id).toBe("central");
  });

  it("is the next place's region on the whole map", () => {
    expect(currentRegion(regions, places, null)?.id).toBe("coast");
  });

  it("is the first open region when there is no next place", () => {
    const done = places.map((place) => ({ ...place, isNext: false }));

    expect(currentRegion(regions, done, null)?.id).toBe("coast");
  });

  it("is none when nothing is open", () => {
    const locked = regions.map((region) => ({
      ...region,
      state: "locked" as const,
    }));

    expect(currentRegion(locked, [], null)).toBeNull();
  });
});

describe("levelCardHref", () => {
  it("opens the place's card over its region's map", () => {
    expect(levelCardHref({ id: "kotor", regionId: "coast" })).toBe(
      "/play/coast?place=kotor",
    );
  });

  it("encodes the id, so it can never add to the URL", () => {
    expect(levelCardHref({ id: "a&b", regionId: "coast" })).toBe(
      "/play/coast?place=a%26b",
    );
  });
});

describe("isFogged", () => {
  it("fogs a locked region only", () => {
    expect(isFogged("locked")).toBe(true);
    expect(isFogged("available")).toBe(false);
    expect(isFogged("error")).toBe(false);
  });
});
