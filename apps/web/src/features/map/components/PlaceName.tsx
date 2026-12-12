import { CONTENT_LANG } from "../model/content";

/** A name pill's centre and size, and its name's font size, in map units. */
export type PlaceLabel = {
  cx: number;
  cy: number;
  width: number;
  height: number;
  fontSize: number;
};

// The map's ink, for the pill's border and its name.
const INK = "#2B2D42";

// The size the export draws a name pill at (LABEL_HEIGHT in build_map.py);
// zoomed in, the build script makes it smaller in the map's units.
export const BASE_LABEL_HEIGHT = 28.5;
// Its name's font size at that size (LABEL_FONT_SIZE in build_map.py).
export const BASE_LABEL_FONT_SIZE = 15;

type PlaceNameProps = {
  /** The pill's centre, size and font size, from the map's geometry. */
  label: PlaceLabel;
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
