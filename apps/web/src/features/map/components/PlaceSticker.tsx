import { KID_COLORS } from "@/lib/kid-colors";

import { mapArtUrl } from "../model/map-art";
import { MAP_GEOMETRY } from "../model/map-geometry";

// The sticker's own box: 100 units square, its centre the sunburst's.
const SIDE = 100;
const CENTRE = SIDE / 2;

// The sunburst: this many rays, every other one drawn, reaching past the
// sticker's round edge so they run out to it.
const RAYS = 16;
const RAY_REACH = SIDE * 0.75;
// The building's room, as a share of the sticker's side, a little above the
// centre so its foot and shadow sit on the glow.
const BUILDING_ROOM = 0.62;
const BUILDING_RISE = 3;

/** Every other wedge of a circle cut into RAYS, as one path. */
function raysPath(): string {
  const step = (2 * Math.PI) / RAYS;
  const point = (angle: number) =>
    `${(CENTRE + Math.cos(angle) * RAY_REACH).toFixed(2)} ${(CENTRE + Math.sin(angle) * RAY_REACH).toFixed(2)}`;
  const wedges = [];
  for (let ray = 0; ray < RAYS; ray += 2) {
    const from = ray * step - Math.PI / 2;
    wedges.push(
      `M${CENTRE} ${CENTRE} L${point(from)} L${point(from + step)} Z`,
    );
  }
  return wedges.join(" ");
}

const RAYS_PATH = raysPath();

/** A four-pointed sparkle of radius `r` around (cx, cy). */
function sparklePath(cx: number, cy: number, r: number): string {
  const w = r * 0.28;
  return (
    `M${cx} ${cy - r} Q${cx + w} ${cy - w} ${cx + r} ${cy} ` +
    `Q${cx + w} ${cy + w} ${cx} ${cy + r} ` +
    `Q${cx - w} ${cy + w} ${cx - r} ${cy} ` +
    `Q${cx - w} ${cy - w} ${cx} ${cy - r} Z`
  );
}

// Where the sparkles shine, around the building, and how big they are.
const SPARKLES = (
  [
    [20, 26, 6],
    [81, 22, 4.5],
    [84, 66, 5],
    [17, 70, 3.5],
  ] as const
).map(([cx, cy, r]) => sparklePath(cx, cy, r));

/**
 * A place's sticker art, the reward for finishing it: its building alone,
 * as the map draws it (build_map.py's place-<id>.svg), standing on a warm
 * glow in a golden sunburst with a few sparkles, in the kid palette's
 * yellows. Flat, like the map. Fills its box; the caller makes it round.
 * Nothing for a place the map does not know.
 */
/**
 * Whether the map has a building for the place, so `PlaceStickerArt` can draw
 * its sticker. A place added to the content before build_map.py has drawn it
 * has none: show `PlaceholderArt` instead.
 */
export function hasPlaceSticker(placeId: string): boolean {
  // Own keys only, so `constructor` and the like are not places.
  return Object.hasOwn(MAP_GEOMETRY.locations, placeId);
}

export function PlaceStickerArt({
  placeId,
  className,
}: {
  placeId: string;
  className?: string;
}) {
  if (!hasPlaceSticker(placeId)) {
    return null;
  }
  const geometry =
    MAP_GEOMETRY.locations[placeId as keyof typeof MAP_GEOMETRY.locations];
  const [, , mapWidth, mapHeight] = MAP_GEOMETRY.viewBox;
  const { spot } = geometry;
  // The building's own box, made square around its centre, so a tall
  // statue and a wide bridge both fill the same room.
  const side = Math.max(spot.width, spot.height);
  const room = SIDE * BUILDING_ROOM;
  const roomX = CENTRE - room / 2;
  const roomY = CENTRE - room / 2 - BUILDING_RISE;
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${SIDE} ${SIDE}`}
      className={className}
    >
      <rect width={SIDE} height={SIDE} fill={KID_COLORS["yellow-soft"]} />
      <path d={RAYS_PATH} fill={KID_COLORS.yellow} opacity={0.55} />
      <circle cx={CENTRE} cy={CENTRE} r={31} fill={KID_COLORS.cream} />
      <circle cx={CENTRE} cy={CENTRE} r={21} fill="white" opacity={0.85} />
      {SPARKLES.map((d) => (
        <path key={d} d={d} fill="white" />
      ))}
      <ellipse
        cx={CENTRE}
        cy={roomY + room - 2}
        rx={room * 0.36}
        ry={3.2}
        fill={KID_COLORS.ink}
        opacity={0.14}
      />
      {/* `spot` is measured from the building's path points, so its outline
          strokes and shadow can reach past it. The frame does not clip them:
          only the sticker's round edge does. The file holds this building
          alone, so nothing else shows outside the frame. */}
      <svg
        x={roomX}
        y={roomY}
        width={room}
        height={room}
        overflow="visible"
        viewBox={`${spot.x + spot.width / 2 - side / 2} ${spot.y + spot.height - side} ${side} ${side}`}
      >
        <image
          href={mapArtUrl(`places/${placeId}.svg`)}
          width={mapWidth}
          height={mapHeight}
        />
      </svg>
    </svg>
  );
}
