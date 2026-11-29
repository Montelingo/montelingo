import type { MapElementState } from "./map-state";

// The sizes of what MontenegroMap draws over the art for towns and regions,
// in the map's units. Earl's placement (earl.ts) keeps clear of the same
// shapes, so both read them from here.

/** A town's dot on the whole map, and the ring around the next one's. */
export const PLACE_DOT = { r: 9, strokeWidth: 3 };
export const NEXT_DOT_RING = { r: 16, strokeWidth: 5 };

/**
 * A town's marker as the export draws it; zoomed in, the build script makes
 * it smaller (`marker.r` in the geometry). Around it: the in-progress arc,
 * and the next place's ring, outside the arc.
 */
export const BASE_MARKER_RADIUS = 24;
export const MARKER_ARC = { gap: 5, strokeWidth: 6 };
export const NEXT_MARKER_RING = { gap: 8, strokeWidth: 6 };

/** How far out a dot's drawing reaches, its outline included. */
export function dotReach(isNext: boolean): number {
  const { r, strokeWidth } = isNext ? NEXT_DOT_RING : PLACE_DOT;
  return r + strokeWidth / 2;
}

/** How far out a marker of radius `r` reaches, its arc or ring included. */
export function markerReach(r: number, isNext: boolean): number {
  const { gap, strokeWidth } = isNext ? NEXT_MARKER_RING : MARKER_ARC;
  return (
    (r * (BASE_MARKER_RADIUS + gap + strokeWidth / 2)) / BASE_MARKER_RADIUS
  );
}

// A region's name on the whole map: this size, on two lines when it is longer
// than this many letters (build_map.py places it with the same rule).
const REGION_NAME_SIZE = 34;
const REGION_NAME_WRAP = 12;
// A letter's width, and a line's height, as shares of the font size.
const LETTER_WIDTH = 0.55;
const LINE_HEIGHT = 1.1;
// The white outline around the name's letters, at scale 1.
const NAME_HALO = 6;

function nameLines(name: string): string[] {
  const spaces = [...name].flatMap((letter, index) =>
    letter === " " ? [index] : [],
  );
  if (name.length <= REGION_NAME_WRAP || spaces.length === 0) {
    return [name];
  }
  const split = spaces.reduce((best, index) =>
    Math.abs(index - name.length / 2) < Math.abs(best - name.length / 2)
      ? index
      : best,
  );
  return [name.slice(0, split), name.slice(split + 1)];
}

export type RegionLabelRegion = {
  name: string;
  state: MapElementState;
  completedCount: number;
  placeCount: number;
};

export type RegionLabel = {
  lines: string[];
  fontSize: number;
  lineHeight: number;
  /** The first line's baseline, so the lines sit centred on the point. */
  firstBaseline: number;
  /** The halo's width around the letters. */
  halo: number;
  /** The lock's centre and size, while the region is locked. */
  lock: { x: number; y: number; size: number } | null;
  /** Everything the label covers. */
  box: { x: number; y: number; width: number; height: number };
};

/**
 * A region's label on the whole map, centred on its name's point: its name
 * (on two lines when long), its count while in progress, and a lock before
 * it while locked. `scale` is how much smaller than on the whole map to draw
 * it (zoomed in, the other regions' names keep their size on screen).
 */
export function regionLabel(
  region: RegionLabelRegion,
  point: { x: number; y: number },
  scale: number,
): RegionLabel {
  const fontSize = REGION_NAME_SIZE * scale;
  const lineHeight = fontSize * LINE_HEIGHT;
  const lines = nameLines(region.name);
  if (region.state === "in-progress") {
    lines.push(`${region.completedCount}/${region.placeCount}`);
  }
  const firstBaseline =
    point.y - ((lines.length - 1) * lineHeight) / 2 + fontSize * 0.35;
  const lineWidth = (line: string) => line.length * fontSize * LETTER_WIDTH;
  const size = fontSize * 0.8;
  const lock =
    region.state === "locked"
      ? {
          x: point.x - lineWidth(lines[0] ?? "") / 2 - size / 2 - 8 * scale,
          y: firstBaseline - fontSize * 0.35,
          size,
        }
      : null;
  const halo = NAME_HALO * scale;
  const width = Math.max(...lines.map(lineWidth)) + halo;
  const height = lines.length * lineHeight + halo;
  const right = point.x + width / 2;
  // The lock's circle reaches 15 of its 24 units from its centre, and its
  // outline a little further.
  const left = Math.min(
    point.x - width / 2,
    lock === null ? Infinity : lock.x - (lock.size * 17) / 24,
  );
  return {
    lines,
    fontSize,
    lineHeight,
    firstBaseline,
    halo,
    lock,
    box: { x: left, y: point.y - height / 2, width: right - left, height },
  };
}
