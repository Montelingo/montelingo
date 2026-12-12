import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { earlSpot, earlToward } from "../model/earl";
import { flightStart, restingFrame } from "../model/earl-flight";
import { MAP_GEOMETRY } from "../model/map-geometry";
import type { MapElementState } from "../model/map-state";
import { mapViewBox } from "../model/map-view";
import { EARL_PLACE_KEY, useEarlFlight } from "./use-earl-flight";

type LocationId = keyof typeof MAP_GEOMETRY.locations;
type RegionId = keyof typeof MAP_GEOMETRY.regions;

const REGIONS = (Object.keys(MAP_GEOMETRY.regions) as RegionId[]).map((id) => ({
  id,
  name: id as string,
  state: "in-progress" as const,
  completedCount: 1,
  placeCount: 6,
}));

function places(completed: LocationId[], nextId: LocationId | null) {
  return (Object.keys(MAP_GEOMETRY.locations) as LocationId[]).map((id) => ({
    id,
    regionId: MAP_GEOMETRY.locations[id].regionId,
    state: (completed.includes(id)
      ? "completed"
      : "available") as MapElementState,
    isNext: id === nextId,
  }));
}

const NOW = places(["budva"], "kotor");
function defined<T>(value: T | null): T {
  if (value === null) {
    throw new Error("Expected a spot");
  }
  return value;
}

const KOTOR = defined(earlSpot(REGIONS, NOW, null));

function prefersReducedMotion(reduce: boolean) {
  const matchMedia = (query: string): Pick<MediaQueryList, "matches"> => ({
    matches: reduce && query === "(prefers-reduced-motion: reduce)",
  });
  vi.stubGlobal("matchMedia", matchMedia);
}

// Renders the hook and runs its first frame.
function renderFlight(current = NOW) {
  const rendered = renderHook(() => useEarlFlight(REGIONS, current, null));
  act(() => {
    vi.advanceTimersToNextFrame();
  });
  return rendered;
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"],
  });
  prefersReducedMotion(false);
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useEarlFlight", () => {
  it("stands Earl at the next place on a first visit, and remembers it", () => {
    const { result } = renderFlight();
    expect(result.current).toEqual({
      frame: restingFrame(KOTOR),
      phase: "resting",
      toward: earlToward(KOTOR, NOW, null),
    });
    expect(localStorage.getItem(EARL_PLACE_KEY)).toBe("kotor");
  });

  it("stands Earl at the next place from the first render, before any frame", () => {
    localStorage.setItem(EARL_PLACE_KEY, "kotor");
    const { result } = renderHook(() => useEarlFlight(REGIONS, NOW, null));
    // What the server draws too, so a reload never blinks him out.
    expect(result.current).toEqual({
      frame: restingFrame(KOTOR),
      phase: "resting",
      toward: earlToward(KOTOR, NOW, null),
    });
  });

  it("is at the start of his flight before the first frame, never at the next place", () => {
    localStorage.setItem(EARL_PLACE_KEY, "budva");
    const from = defined(flightStart("budva", REGIONS, NOW, null));
    const { result } = renderHook(() => useEarlFlight(REGIONS, NOW, null));
    expect(result.current?.phase).toBe("flying");
    expect(result.current?.frame.cx).toBeCloseTo(from.cx);
    // Remembered only once he is on his way, on his first frame.
    expect(localStorage.getItem(EARL_PLACE_KEY)).toBe("budva");
  });

  it("flies from the completed place he stood at, remembering the new one at take-off", () => {
    localStorage.setItem(EARL_PLACE_KEY, "budva");
    const from = defined(flightStart("budva", REGIONS, NOW, null));
    const { result } = renderFlight();
    expect(result.current?.phase).toBe("flying");
    expect(result.current?.frame.cx).toBeCloseTo(from.cx);
    expect(localStorage.getItem(EARL_PLACE_KEY)).toBe("kotor");

    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(result.current?.phase).toBe("flying");
    // Above the straight line from Budva to Kotor, at the same point along it.
    const middle = defined(result.current ?? null).frame;
    const along = (middle.cx - from.cx) / (KOTOR.cx - from.cx);
    const line = from.cy + along * (KOTOR.cy - from.cy);
    expect(middle.cy).toBeLessThan(line - middle.height / 2);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toEqual({
      frame: restingFrame(KOTOR),
      phase: "landed",
      toward: earlToward(KOTOR, NOW, null),
    });
  });

  it("lands at once when reduced motion is switched on mid-flight", () => {
    localStorage.setItem(EARL_PLACE_KEY, "budva");
    const { result } = renderFlight();
    expect(result.current?.phase).toBe("flying");
    prefersReducedMotion(true);
    act(() => {
      vi.advanceTimersToNextFrame();
    });
    expect(result.current).toEqual({
      frame: restingFrame(KOTOR),
      phase: "landed",
      toward: earlToward(KOTOR, NOW, null),
    });
  });

  it("follows the latest map while he stands, with the same next place", () => {
    // Durmitor's dot is beside the north's name, which keeps Earl from his
    // nearest spot; a shorter name frees it.
    const durmitor = places([], "durmitor");
    const named = REGIONS.map((region) => ({
      ...region,
      name: region.id === "north" ? "Sjever i planine" : region.name,
    }));
    const { result, rerender } = renderHook(
      ({ regions }) => useEarlFlight(regions, durmitor, null),
      { initialProps: { regions: named } },
    );
    act(() => {
      vi.advanceTimersToNextFrame();
    });
    const before = result.current?.frame;
    const renamed = REGIONS.map((region) => ({ ...region, name: "N" }));
    rerender({ regions: renamed });
    expect(result.current?.frame).not.toEqual(before);
    expect(result.current?.frame).toEqual(
      restingFrame(defined(earlSpot(renamed, durmitor, null))),
    );
  });

  it("still flies under Strict Mode, which runs the effect twice", () => {
    localStorage.setItem(EARL_PLACE_KEY, "budva");
    const { result } = renderHook(() => useEarlFlight(REGIONS, NOW, null), {
      wrapper: StrictMode,
    });
    act(() => {
      vi.advanceTimersToNextFrame();
    });
    expect(result.current?.phase).toBe("flying");
    expect(localStorage.getItem(EARL_PLACE_KEY)).toBe("kotor");
  });

  it("does not fly with reduced motion: he is at the next place at once", () => {
    prefersReducedMotion(true);
    localStorage.setItem(EARL_PLACE_KEY, "budva");
    const { result } = renderFlight();
    expect(result.current).toEqual({
      frame: restingFrame(KOTOR),
      phase: "resting",
      toward: earlToward(KOTOR, NOW, null),
    });
    expect(localStorage.getItem(EARL_PLACE_KEY)).toBe("kotor");
  });

  it("leaves Earl out with no next place, and forgets nothing", () => {
    localStorage.setItem(EARL_PLACE_KEY, "budva");
    const { result } = renderFlight(places(["budva"], null));
    expect(result.current).toBeNull();
    expect(localStorage.getItem(EARL_PLACE_KEY)).toBe("budva");
  });

  it("stops cleanly when the map goes away mid-flight", () => {
    localStorage.setItem(EARL_PLACE_KEY, "budva");
    const { unmount } = renderFlight();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    unmount();
    expect(() => vi.advanceTimersByTime(2000)).not.toThrow();
    expect(localStorage.getItem(EARL_PLACE_KEY)).toBe("kotor");
  });

  it("still stands Earl at the next place when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { result } = renderFlight();
    expect(result.current?.phase).toBe("resting");
    vi.restoreAllMocks();
  });

  describe("with the next place in another region (#362)", () => {
    // The child completed Ulcinj, in the coast. Cetinje's dot is in the
    // coast's view; Kolasin's is off it.
    const TO_CETINJE = places(["ulcinj"], "cetinje");
    const TO_KOLASIN = places(["ulcinj"], "kolasin");

    function renderView(
      current: ReturnType<typeof places>,
      focusRegionId: string,
    ) {
      const rendered = renderHook(() =>
        useEarlFlight(REGIONS, current, focusRegionId),
      );
      act(() => {
        vi.advanceTimersToNextFrame();
      });
      return rendered;
    }

    it("flies to its dot while it is in the view, and stands there", () => {
      localStorage.setItem(EARL_PLACE_KEY, "ulcinj");
      const { result } = renderView(TO_CETINJE, "coast");
      expect(result.current?.phase).toBe("flying");
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(result.current).toEqual({
        frame: restingFrame(defined(earlSpot(REGIONS, TO_CETINJE, "coast"))),
        phase: "landed",
        toward: earlToward(
          defined(earlSpot(REGIONS, TO_CETINJE, "coast")),
          TO_CETINJE,
          "coast",
        ),
      });
    });

    it("flies off the view toward it when it is out of view, to its dot", () => {
      const view = mapViewBox("coast");
      const inView = ({ cx, cy }: { cx: number; cy: number }) =>
        cx >= view.x &&
        cx <= view.x + view.width &&
        cy >= view.y &&
        cy <= view.y + view.height;
      expect(inView(defined(earlSpot(REGIONS, TO_CETINJE, "coast")))).toBe(
        true,
      );
      expect(inView(defined(earlSpot(REGIONS, TO_KOLASIN, "coast")))).toBe(
        false,
      );
      localStorage.setItem(EARL_PLACE_KEY, "ulcinj");
      const { result } = renderView(TO_KOLASIN, "coast");
      expect(result.current?.phase).toBe("flying");
      expect(localStorage.getItem(EARL_PLACE_KEY)).toBe("kolasin");
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(result.current).toEqual({
        frame: restingFrame(defined(earlSpot(REGIONS, TO_KOLASIN, "coast"))),
        phase: "landed",
        toward: earlToward(
          defined(earlSpot(REGIONS, TO_KOLASIN, "coast")),
          TO_KOLASIN,
          "coast",
        ),
      });
    });

    it("stands by its dot with reduced motion", () => {
      prefersReducedMotion(true);
      localStorage.setItem(EARL_PLACE_KEY, "ulcinj");
      const { result } = renderView(TO_KOLASIN, "coast");
      expect(result.current).toEqual({
        frame: restingFrame(defined(earlSpot(REGIONS, TO_KOLASIN, "coast"))),
        phase: "resting",
        toward: earlToward(
          defined(earlSpot(REGIONS, TO_KOLASIN, "coast")),
          TO_KOLASIN,
          "coast",
        ),
      });
    });

    it("is already standing at it when its region opens", () => {
      localStorage.setItem(EARL_PLACE_KEY, "cetinje");
      const { result } = renderView(TO_CETINJE, "central");
      expect(result.current).toEqual({
        frame: restingFrame(defined(earlSpot(REGIONS, TO_CETINJE, "central"))),
        phase: "resting",
        toward: earlToward(
          defined(earlSpot(REGIONS, TO_CETINJE, "central")),
          TO_CETINJE,
          "central",
        ),
      });
    });
  });
});
