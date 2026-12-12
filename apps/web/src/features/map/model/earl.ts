import { MAP_GEOMETRY } from "./map-geometry";
import { dotReach, markerReach, regionLabel } from "./map-marks";
import {
  type Box,
  isFogged,
  markerBox,
  type MapPlace,
  type MapRegion,
} from "./map-view";

// Earl, the guide eagle, stands beside the next place to go (#359): by its
// dot on the whole map, by its building, name and badge in its zoomed region. He never covers a
// town's dot, marker, ring, name or building, nor a region's name, so he
// tries spots around the place, nearest first, and takes the first that is
// clear.

/** Where Earl stands: the centre of his box, and his height, in map units. */
export type EarlSpot = { cx: number; cy: number; height: number };

/** Earl's art (Earl.tsx) is this many units wide and tall. */
export const EARL_ART_WIDTH = 120;
export const EARL_ART_HEIGHT = 124;

// His height on the whole map, and zoomed in as a share of a marker's radius.
const WHOLE_MAP_HEIGHT = 40;
const MARKER_HEIGHTS = 2.6;
// The gap between Earl and what he stands beside, as a share of his height.
const GAP = 0.08;
// The directions he tries, nearest the place first: beside it, then
// diagonally above and below it, then straight above and below, then just
// off beside it, for a crowded town whose neighbours' cards leave only a
// narrow gap at its side.
const DIRECTIONS = [
  0, 180, -35, -145, 35, 145, -90, 90, 15, 165, -15, -165,
].map((degrees) => (degrees * Math.PI) / 180);
// How far out he tries, as shares of the nearest distance that clears the place.
const REACHES = [1, 1.3, 1.6, 2];

type LocationId = keyof typeof MAP_GEOMETRY.locations;
type RegionId = keyof typeof MAP_GEOMETRY.regions;

export function earlBox({ cx, cy, height }: EarlSpot): Box {
  const width = (height * EARL_ART_WIDTH) / EARL_ART_HEIGHT;
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

/**
 * Where Earl stands on this view of the map, or `null` when there is no next
 * place. When the next place is in another region than the zoomed one, he
 * stands by its dot, as on the whole map, still clear of the zoomed region's
 * towns.
 */
export function earlSpot(
  regions: readonly Pick<
    MapRegion,
    "id" | "name" | "state" | "completedCount" | "placeCount"
  >[],
  places: readonly Pick<MapPlace, "id" | "regionId" | "isNext">[],
  focusRegionId: string | null,
): EarlSpot | null {
  const next = nextAnchor(places, focusRegionId);
  if (next === null) {
    return null;
  }
  const { anchor, height } = next;
  const taken = takenBoxes(regions, places, focusRegionId);
  const candidates = REACHES.flatMap((reach) =>
    DIRECTIONS.map((angle) => {
      const { width } = earlBox({ cx: 0, cy: 0, height });
      // Far enough along this direction for his box to clear the place.
      const half =
        Math.abs(Math.cos(angle)) * (width / 2) +
        Math.abs(Math.sin(angle)) * (height / 2);
      const distance = (reachOf(anchor, angle) + GAP * height + half) * reach;
      return {
        cx: anchor.cx + Math.cos(angle) * distance,
        cy: anchor.cy + Math.sin(angle) * distance,
        height,
      };
    }),
  );
  // With no clear spot (none on today's map), the nearest beside the place.
  return (
    candidates.find((spot) =>
      taken.every((box) => !overlaps(earlBox(spot), box)),
    ) ??
    candidates[0] ??
    null
  );
}

/**
 * The way from Earl to the next place's dot or marker, as a unit vector in
 * map units (x to the right, y down): where he glances when he lands. Straight
 * to the right when he stands on it, or there is no next place.
 */
export function earlToward(
  spot: EarlSpot,
  places: readonly Pick<MapPlace, "id" | "regionId" | "isNext">[],
  focusRegionId: string | null,
): { x: number; y: number } {
  const next = nextAnchor(places, focusRegionId);
  const dx = next === null ? 0 : next.anchor.cx - spot.cx;
  const dy = next === null ? 0 : next.anchor.cy - spot.cy;
  const length = Math.hypot(dx, dy);
  return length === 0 ? { x: 1, y: 0 } : { x: dx / length, y: dy / length };
}

/**
 * What Earl stands beside: a place's dot, as a circle, or in its zoomed region
 * its building, name and badge together, as a box (half its width and height
 * out from its centre).
 */
type Anchor =
  | { cx: number; cy: number; r: number }
  | { cx: number; cy: number; halfWidth: number; halfHeight: number };

/** How far the anchor reaches from its centre along this direction. */
function reachOf(anchor: Anchor, angle: number): number {
  return "r" in anchor
    ? anchor.r
    : Math.abs(Math.cos(angle)) * anchor.halfWidth +
        Math.abs(Math.sin(angle)) * anchor.halfHeight;
}

/**
 * What Earl stands beside, and how tall he is there: the next place's
 * building, name and badge in its zoomed region, its dot elsewhere, with the
 * room each takes up.
 */
function nextAnchor(
  places: readonly Pick<MapPlace, "id" | "regionId" | "isNext">[],
  focusRegionId: string | null,
): { anchor: Anchor; height: number } | null {
  const next = places.find(({ isNext }) => isNext);
  const geometry =
    next === undefined
      ? undefined
      : MAP_GEOMETRY.locations[next.id as LocationId];
  if (next === undefined || geometry === undefined) {
    return null;
  }
  const isZoomed = next.regionId === focusRegionId;
  if (isZoomed) {
    const box = union([
      geometry.card,
      markerBox({
        ...geometry.marker,
        r: markerReach(geometry.marker.r, true),
      }),
    ]);
    return {
      anchor: {
        cx: box.x + box.width / 2,
        cy: box.y + box.height / 2,
        halfWidth: box.width / 2,
        halfHeight: box.height / 2,
      },
      height: geometry.marker.r * MARKER_HEIGHTS,
    };
  }
  return {
    anchor: { ...geometry.dot, r: dotReach(true) },
    height: WHOLE_MAP_HEIGHT,
  };
}

/**
 * What MontenegroMap draws over the art on this view: in the zoomed region,
 * each town's name and building and its marker; elsewhere, each open
 * region's towns' dots (a locked region's are under its fog); and every other
 * region's name.
 */
function takenBoxes(
  regions: readonly Pick<
    MapRegion,
    "id" | "name" | "state" | "completedCount" | "placeCount"
  >[],
  places: readonly Pick<MapPlace, "id" | "regionId" | "isNext">[],
  focusRegionId: string | null,
): Box[] {
  const openRegionIds = new Set(
    regions.filter(({ state }) => !isFogged(state)).map(({ id }) => id),
  );
  const towns = places.flatMap(({ id, regionId, isNext }) => {
    const geometry = MAP_GEOMETRY.locations[id as LocationId];
    if (geometry === undefined) {
      return [];
    }
    const { dot, marker, card } = geometry;
    if (regionId === focusRegionId) {
      return [card, markerBox({ ...marker, r: markerReach(marker.r, isNext) })];
    }
    return openRegionIds.has(regionId)
      ? [markerBox({ ...dot, r: dotReach(isNext) })]
      : [];
  });
  const focus =
    focusRegionId === null
      ? undefined
      : MAP_GEOMETRY.regions[focusRegionId as RegionId];
  const names = regions.flatMap((region) => {
    const geometry = MAP_GEOMETRY.regions[region.id as RegionId];
    return region.id === focusRegionId || geometry === undefined
      ? []
      : [regionLabel(region, geometry.name, focus?.scale ?? 1).box];
  });
  return [...towns, ...names];
}

function union(boxes: Box[]): Box {
  const left = Math.min(...boxes.map(({ x }) => x));
  const top = Math.min(...boxes.map(({ y }) => y));
  const right = Math.max(...boxes.map(({ x, width }) => x + width));
  const bottom = Math.max(...boxes.map(({ y, height }) => y + height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function overlaps(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}
