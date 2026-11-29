import { describe, expect, it } from "vitest";

import { earlSpot } from "./earl";
import { flightDuration, flightFrame, flightStart } from "./earl-flight";
import { MAP_GEOMETRY } from "./map-geometry";
import type { MapElementState } from "./map-state";

const FROM = { cx: 100, cy: 500, height: 40 };
const TO = { cx: 400, cy: 500, height: 40 };

describe("flightFrame", () => {
  it("starts where he stood and lands at the next place, level and his own size", () => {
    for (const [t, spot] of [
      [0, FROM],
      [1, TO],
    ] as const) {
      const frame = flightFrame(FROM, TO, t);
      expect(frame.cx).toBeCloseTo(spot.cx);
      expect(frame.cy).toBeCloseTo(spot.cy);
      expect(frame.height).toBeCloseTo(spot.height);
      expect(frame.tilt).toBeCloseTo(0);
    }
  });

  it("flies in an arc above the straight line, grown a little", () => {
    const middle = flightFrame(FROM, TO, 0.5);
    expect(middle.cy).toBeLessThan(FROM.cy - FROM.height);
    expect(middle.height).toBeGreaterThan(FROM.height);
  });

  it("rises no more than 3 of his heights, however long the flight", () => {
    const far = { ...FROM, cx: FROM.cx + 2000 };
    const top = flightFrame(FROM, far, 0.5);
    expect(FROM.cy - top.cy).toBeLessThanOrEqual(FROM.height * 3);
  });

  it("tilts into the way he flies", () => {
    expect(flightFrame(FROM, TO, 0.5).tilt).toBeGreaterThan(0);
    expect(flightFrame(TO, FROM, 0.5).tilt).toBeLessThan(0);
  });

  it("casts a shadow on the ground under him, smaller while he is high", () => {
    const start = flightFrame(FROM, TO, 0);
    const middle = flightFrame(FROM, TO, 0.5);
    expect(middle.shadow.cx).toBeCloseTo(middle.cx);
    expect(middle.shadow.cy).toBeGreaterThan(middle.cy + middle.height / 2);
    expect(middle.shadow.size).toBeLessThan(start.shadow.size);
  });

  it("fades his shadow in on take-off and out on landing", () => {
    expect(flightFrame(FROM, TO, 0).shadow.opacity).toBe(0);
    expect(flightFrame(FROM, TO, 0.5).shadow.opacity).toBeGreaterThan(0);
    expect(flightFrame(FROM, TO, 1).shadow.opacity).toBeCloseTo(0);
  });

  it("moves slowly at the start and the end, quickly in the middle", () => {
    const step = (t: number) =>
      flightFrame(FROM, TO, t + 0.05).cx - flightFrame(FROM, TO, t).cx;
    expect(step(0)).toBeLessThan(step(0.475));
    expect(step(0.95)).toBeLessThan(step(0.475));
  });
});

describe("flightDuration", () => {
  it("takes 1 to 1.5 seconds, longer for longer flights", () => {
    const short = flightDuration(FROM, { ...FROM, cx: FROM.cx + 50 });
    const long = flightDuration(FROM, { ...FROM, cx: FROM.cx + 5000 });
    expect(short).toBeGreaterThanOrEqual(1000);
    expect(long).toBeLessThanOrEqual(1500);
    expect(long).toBeGreaterThan(short);
  });
});

type LocationId = keyof typeof MAP_GEOMETRY.locations;
type RegionId = keyof typeof MAP_GEOMETRY.regions;

const REGIONS = (Object.keys(MAP_GEOMETRY.regions) as RegionId[]).map((id) => ({
  id,
  name: id,
  state: "in-progress" as const,
  completedCount: 1,
  placeCount: 6,
}));

// Every place, with these completed and this one next.
function places(completed: LocationId[], nextId: LocationId) {
  return (Object.keys(MAP_GEOMETRY.locations) as LocationId[]).map((id) => ({
    id,
    regionId: MAP_GEOMETRY.locations[id].regionId,
    state: (completed.includes(id)
      ? "completed"
      : "available") as MapElementState,
    isNext: id === nextId,
  }));
}

function standingAt(id: LocationId, focusRegionId: string | null) {
  return earlSpot(
    REGIONS,
    places([], id).map((place) => ({ ...place, isNext: place.id === id })),
    focusRegionId,
  );
}

describe("flightStart", () => {
  it("flies from the place he stood at, once the child has completed it", () => {
    const now = places(["budva"], "kotor");
    expect(flightStart("budva", REGIONS, now, null)).toEqual(
      standingAt("budva", null),
    );
    expect(flightStart("budva", REGIONS, now, "coast")).toEqual(
      standingAt("budva", "coast"),
    );
  });

  it("flies across regions on the whole map", () => {
    const now = places(["ulcinj"], "cetinje");
    expect(flightStart("ulcinj", REGIONS, now, null)).toEqual(
      standingAt("ulcinj", null),
    );
  });

  it.each([
    ["nothing is remembered", null, places([], "kotor")],
    ["he already stands there", "kotor", places(["budva"], "kotor")],
    // Another child on this device, or a place since reset: no flight.
    [
      "the remembered place is not completed",
      "bar",
      places(["budva"], "kotor"),
    ],
    ["the place is unknown", "atlantis", places(["budva"], "kotor")],
  ] as const)("does not fly when %s", (_, remembered, now) => {
    expect(flightStart(remembered, REGIONS, now, null)).toBeNull();
  });

  it("does not fly in a zoomed region when either place is in another (#362)", () => {
    expect(
      flightStart("ulcinj", REGIONS, places(["ulcinj"], "cetinje"), "coast"),
    ).toBeNull();
    expect(
      flightStart("ulcinj", REGIONS, places(["ulcinj"], "cetinje"), "central"),
    ).toBeNull();
  });

  it("does not fly when there is no next place", () => {
    const done = places(["budva"], "kotor").map((place) => ({
      ...place,
      isNext: false,
    }));
    expect(flightStart("budva", REGIONS, done, null)).toBeNull();
  });
});
