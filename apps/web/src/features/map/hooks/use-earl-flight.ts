"use client";

import { useEffectEvent, useLayoutEffect, useState } from "react";

import { earlSpot, earlToward } from "../model/earl";
import {
  type EarlFrame,
  flightDuration,
  flightFrame,
  flightStart,
  restingFrame,
} from "../model/earl-flight";
import type { MapPlace, MapRegion } from "../model/map-view";

/** Where this device remembers the place Earl last stood at. */
export const EARL_PLACE_KEY = "montelingo.earl.place";

export type EarlState = {
  frame: EarlFrame;
  /** Standing as he was found, flying, or just landed (he settles). */
  phase: "resting" | "flying" | "landed";
  /**
   * The way from where he stands to the next place, a unit vector: where he
   * glances, and which wing he opens, when he lands.
   */
  toward: { x: number; y: number };
};

// Storage can be blocked (private browsing, a full disk): Earl then simply
// stands at the next place.
function remembered(): string | null {
  try {
    return localStorage.getItem(EARL_PLACE_KEY);
  } catch {
    return null;
  }
}

function remember(placeId: string) {
  try {
    localStorage.setItem(EARL_PLACE_KEY, placeId);
  } catch {
    // Nothing to do: the next visit stands him at the next place.
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

// What the effect decided for this view and next place: he stands (as found,
// or after landing), or he is in the air at this frame.
type Decision =
  | { key: string; phase: "resting" | "landed" }
  | { key: string; phase: "flying"; frame: EarlFrame };

/**
 * Earl on this view of the map (#360): standing at the next place, or flying
 * there from the place he last stood at, once the child has completed it.
 * `null` when there is no next place. Until it knows whether he flies (this
 * device's memory, which the server cannot see), he stands at the next place,
 * so the server draws him and a reload never blinks him out. A flight puts
 * him at its start before the first paint, so he is never seen at the next
 * place first. Standing, his spot always follows the latest map. The flight
 * runs frame by frame; leaving the map stops it.
 */
export function useEarlFlight(
  regions: readonly Pick<
    MapRegion,
    "id" | "name" | "state" | "completedCount" | "placeCount"
  >[],
  places: readonly Pick<MapPlace, "id" | "regionId" | "state" | "isNext">[],
  focusRegionId: string | null,
): EarlState | null {
  const [decision, setDecision] = useState<Decision | null>(null);
  const nextId = places.find(({ isNext }) => isNext)?.id ?? null;
  const to = earlSpot(regions, places, focusRegionId);
  const key = `${focusRegionId ?? ""}/${nextId ?? ""}`;
  // Where he flies from and to, from the latest map: the effect below runs
  // again only when the next place or the view changes.
  const route = useEffectEvent(() => {
    const from =
      to === null || prefersReducedMotion()
        ? null
        : flightStart(remembered(), regions, places, focusRegionId);
    return { to, from };
  });

  // A layout effect: on a client navigation it runs before the first paint,
  // so a flight starts where it should, not at the next place.
  useLayoutEffect(() => {
    const { to, from } = route();
    if (nextId === null || to === null) {
      return;
    }
    const landingId = nextId;
    // He is remembered at the next place on his first frame: from then on
    // it is where he stands, even if the child taps a place before he lands.
    // Not sooner: Strict Mode runs this effect twice, and the second run must
    // still find where he flies from.
    let request = 0;
    if (from === null) {
      request = requestAnimationFrame(() => {
        remember(landingId);
        setDecision({ key, phase: "resting" });
      });
      return () => cancelAnimationFrame(request);
    }
    // At the start of his flight before the page is painted, not standing
    // at the next place he is about to fly to.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- must land before paint
    setDecision({ key, phase: "flying", frame: flightFrame(from, to, 0) });
    const duration = flightDuration(from, to);
    let start: number | null = null;
    const step = () => {
      const now = performance.now();
      if (start === null) {
        start = now;
        remember(landingId);
      }
      const t = (now - start) / duration;
      // Reduced motion switched on mid-flight lands him at once.
      if (t >= 1 || prefersReducedMotion()) {
        setDecision({ key, phase: "landed" });
        return;
      }
      setDecision({ key, phase: "flying", frame: flightFrame(from, to, t) });
      request = requestAnimationFrame(step);
    };
    request = requestAnimationFrame(step);
    return () => cancelAnimationFrame(request);
  }, [key, nextId]);

  if (to === null) {
    return null;
  }
  const toward = earlToward(to, places, focusRegionId);
  if (decision === null || decision.key !== key) {
    return { frame: restingFrame(to), phase: "resting", toward };
  }
  return decision.phase === "flying"
    ? { frame: decision.frame, phase: "flying", toward }
    : { frame: restingFrame(to), phase: decision.phase, toward };
}
