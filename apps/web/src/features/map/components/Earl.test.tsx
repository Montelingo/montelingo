import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EarlArt } from "./Earl";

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

describe("EarlArt", () => {
  it("raises each wing about its shoulder, mirrored", () => {
    expect(wings(30)).toEqual(["rotate(30 26 77)", "rotate(-30 94 77)"]);
  });

  it("holds the wings at rest by default", () => {
    expect(wings()).toEqual(["rotate(0 26 77)", "rotate(0 94 77)"]);
  });
});
