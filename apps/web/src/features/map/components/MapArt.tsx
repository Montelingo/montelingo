import { cn } from "@/lib/cn";
import { fredoka } from "@/lib/fonts";

import { mapArtUrl } from "../model/map-art";
import { MAP_GEOMETRY } from "../model/map-geometry";
import { MapBaseImage } from "./MapBaseImage";
import {
  BASE_LABEL_FONT_SIZE,
  BASE_LABEL_HEIGHT,
  type PlaceLabel,
  PlaceName,
} from "./PlaceName";

// The whole country with a little margin, so all three regions show whole,
// and more below it, so the south coast stays clear of the Montelingo badge
// in the frame's bottom-left corner.
const MARGIN = 30;
const BADGE_ROOM = 220;
const VIEW = {
  x: MAP_GEOMETRY.focus.x - MARGIN,
  y: MAP_GEOMETRY.focus.y - MARGIN,
  width: MAP_GEOMETRY.focus.width + 2 * MARGIN,
  height: MAP_GEOMETRY.focus.height + 2 * MARGIN + BADGE_ROOM,
};

// The regions the map's geometry knows, whose art files share their ids.
const REGIONS = Object.keys(MAP_GEOMETRY.regions);

type Location =
  (typeof MAP_GEOMETRY.locations)[keyof typeof MAP_GEOMETRY.locations];

// Every town's name the same size, whatever its region: the size of the
// region that draws its names smallest, the coast, where the Bay of Kotor's
// names already fit side by side. Each region sizes its names for its own
// zoom, so the north's and the centre's come out smaller here.
const NAME_SCALE = Math.min(
  ...Object.values(MAP_GEOMETRY.regions).map(({ scale }) => scale),
);

// A town's name pill at NAME_SCALE, still centred on the town's spot.
function homeLabel({ regionId, label }: Location): PlaceLabel {
  const factor = NAME_SCALE / MAP_GEOMETRY.regions[regionId].scale;
  return {
    cx: label.cx,
    cy: label.cy,
    width: label.width * factor,
    height: BASE_LABEL_HEIGHT * NAME_SCALE,
    fontSize: BASE_LABEL_FONT_SIZE * NAME_SCALE,
  };
}

// The map's art as a picture, for the welcome and setup screens (Figma "1 ·
// Welcome & Auth"): every region's scenery and buildings, each town's name
// under its building, every name the same size (NAME_SCALE), with no state or
// controls. The country fits its box whole, and the art around it
// (the sea and the neighbours, which go on past the export's edges) fills the
// rest. Decorative: hidden from screen readers.
export function MapArt() {
  const [, , width, height] = MAP_GEOMETRY.viewBox;
  return (
    <svg
      aria-hidden="true"
      viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
      preserveAspectRatio="xMidYMid meet"
      className={cn(
        fredoka.className,
        "absolute inset-0 size-full overflow-hidden",
      )}
    >
      <MapBaseImage />
      {REGIONS.map((region) => (
        <image
          key={`decorations-${region}`}
          href={mapArtUrl(`decorations-${region}.svg`)}
          width={width}
          height={height}
        />
      ))}
      {REGIONS.map((region) => (
        <image
          key={`places-${region}`}
          href={mapArtUrl(`places-${region}.svg`)}
          width={width}
          height={height}
        />
      ))}
      {Object.entries(MAP_GEOMETRY.locations).map(([id, location]) => (
        <PlaceName key={id} label={homeLabel(location)} name={location.name} />
      ))}
    </svg>
  );
}
