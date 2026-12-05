import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { EarlState } from "../hooks/use-earl-flight";
import { restingFrame } from "../model/earl-flight";
import { EarlArt, EarlOnMap } from "./Earl";

function wings(wing?: number) {
  const { container } = render(
    <svg>
      <EarlArt wing={wing} />
    </svg>,
  );
  return ["left", "right"].map((side) =>
    container
      .querySelector(`[data-earl-wing="${side}"]`)
      ?.closest("g[transform]")
      ?.getAttribute("transform"),
  );
}

const GREETING = {
  head: "motion-safe:animate-earl-arrive-head",
  eyes: "motion-safe:animate-earl-arrive-eyes",
  wing: "motion-safe:animate-earl-arrive-wing",
};

/** Earl drawn on the map in this phase, the next place this way from him. */
function earlOnMap(phase: EarlState["phase"], x = 1) {
  const frame = restingFrame({ cx: 100, cy: 100, height: 40 });
  const { container } = render(
    <svg>
      <EarlOnMap earl={{ frame, phase, toward: { x, y: 0 } }} />
    </svg>,
  );
  const classOf = (selector: string) =>
    container.querySelector(selector)?.getAttribute("class") ?? null;
  return {
    head: classOf("[data-earl-head]"),
    eyes: classOf("[data-earl-eyes]"),
    left:
      container
        .querySelector('[data-earl-wing="left"]')
        ?.closest("g")
        ?.getAttribute("class") ?? null,
    right:
      container
        .querySelector('[data-earl-wing="right"]')
        ?.closest("g")
        ?.getAttribute("class") ?? null,
    side: (
      container.querySelector('[data-testid="earl"] g g g') as SVGGElement
    ).style.getPropertyValue("--earl-side"),
  };
}

describe("EarlArt", () => {
  it("raises each wing about its shoulder, mirrored", () => {
    expect(wings(30)).toEqual(["rotate(30 26 77)", "rotate(-30 94 77)"]);
  });

  it("holds the wings at rest by default", () => {
    expect(wings()).toEqual(["rotate(0 26 77)", "rotate(0 94 77)"]);
  });
});

describe("EarlOnMap", () => {
  it("greets the child once he has landed: glances, then opens the wing on the place's side", () => {
    expect(earlOnMap("landed", 1)).toEqual({
      head: GREETING.head,
      eyes: GREETING.eyes,
      left: null,
      right: GREETING.wing,
      side: "1",
    });
  });

  it("opens his left wing when the place is on his left", () => {
    expect(earlOnMap("landed", -1)).toMatchObject({
      left: GREETING.wing,
      right: null,
      side: "-1",
    });
  });

  it("stays still while resting or flying", () => {
    for (const phase of ["resting", "flying"] as const) {
      expect(earlOnMap(phase)).toEqual({
        head: null,
        eyes: null,
        left: null,
        right: null,
        side: "",
      });
    }
  });
});
