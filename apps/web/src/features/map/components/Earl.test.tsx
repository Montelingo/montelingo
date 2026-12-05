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
      ?.closest("g")
      ?.getAttribute("transform"),
  );
}

function headClass(phase: EarlState["phase"]) {
  const frame = restingFrame({ cx: 100, cy: 100, height: 40 });
  const { container } = render(
    <svg>
      <EarlOnMap earl={{ frame, phase }} />
    </svg>,
  );
  return container.querySelector("[data-earl-head]")?.getAttribute("class");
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
  it("tilts his head once he has landed, only with motion", () => {
    expect(headClass("landed")).toBe("motion-safe:animate-earl-head-tilt");
  });

  it("keeps his head still while resting or flying", () => {
    expect(headClass("resting")).toBeNull();
    expect(headClass("flying")).toBeNull();
  });
});
