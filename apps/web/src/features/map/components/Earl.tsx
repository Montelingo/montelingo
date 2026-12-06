import type { CSSProperties } from "react";

import type { EarlState } from "../hooks/use-earl-flight";
import { EARL_ART_HEIGHT, EARL_ART_WIDTH } from "../model/earl";

// Earl, the guide eagle, from the designers' Figma component ("Guide eagle"
// in the map handoff), facing the child. He is drawn here, not in the map's
// cached art, because he moves. His wings are their own shapes, so they
// flap in flight (#361), each about where it joins the body. His art is
// 120 × 124 units.

const INK = "#2B2D42";
const WING = "#6E4520";
const BODY = "#8B5A2B";
const BELLY = "#C9965E";
const BEAK = "#FFC93C";
const FEET = "#F0A13A";
const CHEEK = "#FF8FA3";

// Where each wing joins the body, in his art's units: the middle of the
// wing's edge under the body.
const SHOULDERS = { left: [26, 77], right: [94, 77] } as const;
// Where his head turns (his neck) and his eyes blink (their middle).
const NECK = "60px 56px";
const EYES = "60px 35px";

/**
 * How he greets the child when he lands at the next place: which side of
 * him it is on (the wing he opens), and the way he glances there, a unit
 * vector (x to the right, y down).
 */
export type EarlArrival = {
  side: "left" | "right";
  look: { x: number; y: number };
};

// His arrival, once, after touchdown (see the earl-arrive-* keyframes): he
// glances at the place, looks back at the child with a blink, then opens
// the wing on its side, "Come see!", and is back at rest. Only with motion.
const ARRIVE = {
  head: "motion-safe:animate-earl-arrive-head",
  eyes: "motion-safe:animate-earl-arrive-eyes",
  wing: "motion-safe:animate-earl-arrive-wing",
};

type ArrivalStyle = CSSProperties & {
  "--earl-side": number;
  "--earl-look-x": number;
  "--earl-look-y": number;
};

/**
 * Earl standing still, `height` px tall, for a screen of his own such as the
 * offline screen. Decorative: the screen's words say what it means.
 */
export function EarlPicture({ height }: { height: number }) {
  return (
    <svg
      viewBox={`0 0 ${EARL_ART_WIDTH} ${EARL_ART_HEIGHT}`}
      width={(height * EARL_ART_WIDTH) / EARL_ART_HEIGHT}
      height={height}
      aria-hidden="true"
      focusable="false"
    >
      <EarlArt />
    </svg>
  );
}

/**
 * Earl's art, his wings raised by `wing` degrees from rest: the left one
 * turns clockwise about its shoulder, the right one the other way. With
 * `arrival`, he plays his greeting once.
 */
export function EarlArt({
  wing = 0,
  arrival,
}: {
  wing?: number;
  arrival?: EarlArrival;
}) {
  const style: ArrivalStyle | undefined =
    arrival === undefined
      ? undefined
      : {
          "--earl-side": arrival.side === "right" ? 1 : -1,
          "--earl-look-x": arrival.look.x,
          "--earl-look-y": arrival.look.y,
        };
  const opens = (side: "left" | "right") =>
    arrival?.side === side ? ARRIVE.wing : undefined;
  return (
    <g style={style}>
      <g transform={`rotate(${wing} ${SHOULDERS.left.join(" ")})`}>
        <g
          className={opens("left")}
          style={{ transformOrigin: `${SHOULDERS.left.join("px ")}px` }}
        >
          <path
            data-earl-wing="left"
            d="M22 70C8 74 2 88 6 100C16 98 24 92 30 84L22 70Z"
            fill={WING}
            stroke={INK}
            strokeWidth={3}
            strokeLinejoin="round"
          />
        </g>
      </g>
      <g transform={`rotate(${-wing} ${SHOULDERS.right.join(" ")})`}>
        <g
          className={opens("right")}
          style={{ transformOrigin: `${SHOULDERS.right.join("px ")}px` }}
        >
          <path
            data-earl-wing="right"
            d="M98 70C112 74 118 88 114 100C104 98 96 92 90 84L98 70Z"
            fill={WING}
            stroke={INK}
            strokeWidth={3}
            strokeLinejoin="round"
          />
        </g>
      </g>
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
      <g
        data-earl-head
        className={arrival && ARRIVE.head}
        style={{ transformOrigin: NECK }}
      >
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
        <g
          data-earl-eyes
          className={arrival && ARRIVE.eyes}
          style={{ transformOrigin: EYES }}
        >
          <circle cx={51} cy={35} r={5} fill={INK} />
          <circle cx={69} cy={35} r={5} fill={INK} />
          <circle cx={52.6} cy={33.4} r={1.6} fill="white" />
          <circle cx={70.6} cy={33.4} r={1.6} fill="white" />
        </g>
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
    </g>
  );
}

// What he does after each phase: bob while he waits, settle (a dip, then
// the bob) once he lands, and nothing in the air. All only with motion.
const PHASE_MOTION: Record<EarlState["phase"], string | undefined> = {
  resting: "motion-safe:animate-earl-bob",
  landed: "motion-safe:animate-earl-land",
  flying: undefined,
};

/**
 * Earl on the map, at one frame: standing, flying (tilted, grown a little,
 * his wings beating, with his shadow on the ground under him), or just
 * landed. Decoration
 * only: hidden from screen readers, and a tap goes through him to the place
 * below, even mid-flight.
 */
export function EarlOnMap({ earl }: { earl: EarlState }) {
  const { frame, phase, toward } = earl;
  const arrival: EarlArrival | undefined =
    phase === "landed"
      ? { side: toward.x < 0 ? "left" : "right", look: toward }
      : undefined;
  const { cx, cy, height, tilt, shadow } = frame;
  return (
    <g
      data-testid="earl"
      // For the E2E tests (#363), which wait for him to land.
      data-phase={phase}
      aria-hidden="true"
      className="pointer-events-none"
    >
      {phase === "flying" ? (
        <ellipse
          cx={shadow.cx}
          cy={shadow.cy}
          rx={shadow.size / 2}
          ry={shadow.size / 6}
          fill={INK}
          opacity={shadow.opacity}
        />
      ) : null}
      <g
        transform={`translate(${cx} ${cy}) rotate(${tilt}) scale(${height / EARL_ART_HEIGHT}) translate(${-EARL_ART_WIDTH / 2} ${-EARL_ART_HEIGHT / 2})`}
      >
        <g className={PHASE_MOTION[phase]}>
          <EarlArt wing={frame.wing} arrival={arrival} />
        </g>
      </g>
    </g>
  );
}
