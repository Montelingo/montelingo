import { CONTENT_LANG } from "../model/content";
import type { MAP_GEOMETRY } from "../model/map-geometry";

type Label =
  (typeof MAP_GEOMETRY.locations)[keyof typeof MAP_GEOMETRY.locations]["label"];

// The map's ink, for the pill's border and its name.
const INK = "#2B2D42";

// The size the export draws a name pill at; zoomed in, the build script
// makes it smaller in the map's units.
export const BASE_LABEL_HEIGHT = 28.5;

type PlaceNameProps = {
  /** The pill's centre, size and font size, from the map's geometry. */
  label: Label;
  /** The place's name in Montenegrin, as the content writes it. */
  name: string;
};

// A town's name pill, centred on the town's real spot, its building standing
// on it in the art (#409): on a region's map and on the welcome screens' map.
export function PlaceName({ label, name }: PlaceNameProps) {
  const scale = label.height / BASE_LABEL_HEIGHT;
  return (
    <>
      <rect
        x={label.cx - label.width / 2}
        y={label.cy - label.height / 2}
        width={label.width}
        height={label.height}
        rx={label.height / 2}
        fill="white"
        stroke={INK}
        strokeWidth={2.5 * scale}
      />
      <text
        lang={CONTENT_LANG}
        x={label.cx}
        y={label.cy + label.fontSize * 0.36}
        textAnchor="middle"
        fontSize={label.fontSize}
        fill={INK}
      >
        {name.toLocaleUpperCase(CONTENT_LANG)}
      </text>
    </>
  );
}
