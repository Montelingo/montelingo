import { earlSpot, type EarlSpot } from "./earl";
import type { MapPlace, MapRegion } from "./map-view";

// Earl's flight to the next place (#360), as plain numbers, so it can be
// tested without timers: where he is at a moment of the flight, how long it
// takes, and whether there is one. EarlOnMap draws the frames.

/** Earl at one moment: his spot, his tilt, and his shadow on the ground. */
export type EarlFrame = EarlSpot & {
  /** Degrees, clockwise: he leans into the way he flies. */
  tilt: number;
  /** Degrees each wing is raised from rest, about its shoulder (#361). */
  wing: number;
  /**
   * The shadow's centre and width, in map units, and its opacity: none on
   * the ground (he has no shadow standing), fading in as he takes off.
   */
  shadow: { cx: number; cy: number; size: number; opacity: number };
};

// How high he flies: a share of the flight's length, but at least this many
// of his heights, so a short hop still rises, and at most this many, so a
// long flight stays on the map.
const ARC = 0.3;
const MIN_ARC_HEIGHTS = 1.2;
const MAX_ARC_HEIGHTS = 3;
// How much bigger he grows at the top, as if nearer the child.
const LIFT = 0.15;
const MAX_TILT = 14;
// His shadow: its width under him standing, as a share of his height, and
// how much smaller it is at the top.
const SHADOW_SIZE = 0.6;
const SHADOW_SHRINK = 0.5;
const SHADOW_OPACITY = 0.2;
// How soon the shadow is at full strength, as a share of the way up.
const SHADOW_FADE = 0.3;
// His wings: this many beats, quick at take-off and slowing, up to this
// angle from rest, then a glide with them still for the last of the flight.
const WING_BEATS = 3;
const WING_ANGLE = 60;
const GLIDE_FROM = 0.8;
// How much slower the last beat is than the first: 0.6 slower, so 0.4 of
// the pace.
const WING_SLOWING = 0.6;
// The flight's length in time: this, plus this per height flown, kept
// between 1 and 1.5 seconds.
const BASE_DURATION = 900;
const DURATION_PER_HEIGHT = 40;
const MIN_DURATION = 1000;
const MAX_DURATION = 1500;

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Earl at rest at his spot. */
export function restingFrame(spot: EarlSpot): EarlFrame {
  return flightFrame(spot, spot, 1);
}

/**
 * Earl at `t` (0 to 1) of his flight from `from` to `to`: along an arc
 * above the straight line, easing out of the start and into the landing,
 * leaning into the way he flies and growing a little at the top. His shadow
 * follows the straight line, under him, and shrinks while he is high.
 */
export function flightFrame(
  from: EarlSpot,
  to: EarlSpot,
  t: number,
): EarlFrame {
  const e = easeInOut(Math.min(Math.max(t, 0), 1));
  const dx = to.cx - from.cx;
  const length = Math.hypot(dx, to.cy - from.cy);
  const baseHeight = lerp(from.height, to.height, e);
  // Along the straight line, then raised by the arc: a parabola, at its top
  // halfway, and at the ends on the line.
  const arc =
    length === 0
      ? 0
      : Math.min(
          Math.max(length * ARC, from.height * MIN_ARC_HEIGHTS),
          from.height * MAX_ARC_HEIGHTS,
        );
  const rise = 4 * arc * e * (1 - e);
  const ground = { cx: lerp(from.cx, to.cx, e), cy: lerp(from.cy, to.cy, e) };
  // 0 at the ends, 1 at the top; always 0 when he does not move.
  const up = length === 0 ? 0 : Math.sin(Math.PI * e);
  return {
    cx: ground.cx,
    cy: ground.cy - rise,
    height: baseHeight * (1 + LIFT * up),
    tilt: length === 0 ? 0 : (MAX_TILT * dx * up) / length,
    wing: length === 0 ? 0 : wingAngle(t),
    shadow: {
      cx: ground.cx,
      cy: ground.cy + baseHeight / 2,
      size: baseHeight * SHADOW_SIZE * (1 - SHADOW_SHRINK * up),
      opacity: SHADOW_OPACITY * Math.min(up / SHADOW_FADE, 1),
    },
  };
}

/**
 * How far his wings are raised at `t` of the flight (not eased: the beats
 * keep their own pace). The beats so far grow quickly and then more slowly,
 * to a whole number at the glide, so each beat is slower than the last, the
 * last still a beat, and the wings are at rest when the glide starts.
 */
function wingAngle(t: number): number {
  const f = Math.min(Math.max(t, 0), GLIDE_FROM) / GLIDE_FROM;
  // Slows to this share of its starting pace by the glide.
  const k = 1 - WING_SLOWING;
  const beats = (WING_BEATS * f * (2 - (1 - k) * f)) / (1 + k);
  return (WING_ANGLE * (1 - Math.cos(2 * Math.PI * beats))) / 2;
}

/** How long the flight takes, in milliseconds. */
export function flightDuration(from: EarlSpot, to: EarlSpot): number {
  const heights = Math.hypot(to.cx - from.cx, to.cy - from.cy) / from.height;
  return Math.min(
    Math.max(BASE_DURATION + DURATION_PER_HEIGHT * heights, MIN_DURATION),
    MAX_DURATION,
  );
}

/**
 * Where Earl's flight starts on this view, or `null` when he simply stands
 * at the next place. He flies from the place he last stood at (remembered on
 * this device) only once the child has completed it: so not on a first
 * visit, nor for another child on the same device, who has not. In a zoomed
 * region he flies from one of its places, to the next place wherever it is:
 * to its marker in this region, or to its dot in another (#362), off the
 * view's edge when the dot is off the screen.
 */
export function flightStart(
  rememberedId: string | null,
  regions: readonly Pick<
    MapRegion,
    "id" | "name" | "state" | "completedCount" | "placeCount"
  >[],
  places: readonly Pick<MapPlace, "id" | "regionId" | "state" | "isNext">[],
  focusRegionId: string | null,
): EarlSpot | null {
  const next = places.find(({ isNext }) => isNext);
  const remembered = places.find(({ id }) => id === rememberedId);
  if (
    next === undefined ||
    remembered === undefined ||
    remembered.id === next.id ||
    remembered.state !== "completed"
  ) {
    return null;
  }
  if (focusRegionId !== null && remembered.regionId !== focusRegionId) {
    return null;
  }
  return earlSpot(
    regions,
    places.map((place) => ({ ...place, isNext: place.id === remembered.id })),
    focusRegionId,
  );
}
