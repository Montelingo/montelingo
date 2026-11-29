import { earlBox, EARL_ART_HEIGHT, type EarlSpot } from "../model/earl";

// Earl, the guide eagle, from the designers' Figma component ("Guide eagle"
// in the map handoff), facing the child. He is drawn here, not in the map's
// cached art, because he moves. His wings are their own shapes, so they can
// flap later (#361). His art is 120 × 124 units.

const INK = "#2B2D42";
const WING = "#6E4520";
const BODY = "#8B5A2B";
const BELLY = "#C9965E";
const BEAK = "#FFC93C";
const FEET = "#F0A13A";
const CHEEK = "#FF8FA3";

export function EarlArt() {
  return (
    <g>
      <path
        data-earl-wing="left"
        d="M22 70C8 74 2 88 6 100C16 98 24 92 30 84L22 70Z"
        fill={WING}
        stroke={INK}
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <path
        data-earl-wing="right"
        d="M98 70C112 74 118 88 114 100C104 98 96 92 90 84L98 70Z"
        fill={WING}
        stroke={INK}
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <path
        d="M60 44C82 44 94 62 94 84C94 104 80 114 60 114C40 114 26 104 26 84C26 62 38 44 60 44Z"
        fill={BODY}
        stroke={INK}
        strokeWidth={3}
      />
      <ellipse cx={60} cy={88} rx={17} ry={20} fill={BELLY} />
      <path
        d="M52 82C54.67 84.67 57.33 84.67 60 82C62.67 84.67 65.33 84.67 68 82M52 92C54.67 94.67 57.33 94.67 60 92C62.67 94.67 65.33 94.67 68 92"
        fill="none"
        stroke={BODY}
        strokeWidth={2.4}
        strokeLinecap="round"
      />
      <path
        d="M54 120L50 112L46 120M50 112V121M74 120L70 112L66 120M70 112V121"
        fill="none"
        stroke={FEET}
        strokeWidth={3.5}
        strokeLinecap="round"
      />
      <circle
        cx={60}
        cy={38}
        r={25}
        fill="white"
        stroke={INK}
        strokeWidth={3}
      />
      <path
        d="M46 16C50 8 56 6 60 4C60 9 62 12 66 14C70 11 74 11 77 13C74 15 73 18 73 21"
        fill="white"
        stroke={INK}
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <circle cx={51} cy={35} r={5} fill={INK} />
      <circle cx={69} cy={35} r={5} fill={INK} />
      <circle cx={52.6} cy={33.4} r={1.6} fill="white" />
      <circle cx={70.6} cy={33.4} r={1.6} fill="white" />
      <path
        d="M52 44H68C68 50 65 55 60 58C55 55 52 50 52 44Z"
        fill={BEAK}
        stroke={INK}
        strokeWidth={2.6}
        strokeLinejoin="round"
      />
      <path
        d="M60 58C59 60 60 62 62 62"
        fill="none"
        stroke={INK}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      <ellipse cx={42} cy={46} rx={5} ry={3} fill={CHEEK} opacity={0.7} />
      <ellipse cx={78} cy={46} rx={5} ry={3} fill={CHEEK} opacity={0.7} />
    </g>
  );
}

/**
 * Earl standing at his spot on the map, bobbing slowly while he waits (with
 * reduced motion, still). Decoration only: hidden from screen readers, and a
 * tap goes through him to the place below.
 */
export function EarlOnMap({ spot }: { spot: EarlSpot }) {
  const { x, y } = earlBox(spot);
  return (
    <g
      data-testid="earl"
      aria-hidden="true"
      className="pointer-events-none"
      transform={`translate(${x} ${y}) scale(${spot.height / EARL_ART_HEIGHT})`}
    >
      <g className="motion-safe:animate-earl-bob">
        <EarlArt />
      </g>
    </g>
  );
}
