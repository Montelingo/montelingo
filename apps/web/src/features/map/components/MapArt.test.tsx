import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MAP_GEOMETRY } from "../model/map-geometry";
import { MapArt } from "./MapArt";

describe("MapArt", () => {
  it("names every town under its building, in Montenegrin capitals", () => {
    const { container } = render(<MapArt />);

    const names = [...container.querySelectorAll("text")].map((text) => [
      text.textContent,
      text.getAttribute("lang"),
    ]);
    expect(names).toHaveLength(Object.keys(MAP_GEOMETRY.locations).length);
    expect(names).toContainEqual(["PLJEVLJA", "sr-Latn-ME"]);
    expect(names).toContainEqual(["NIKŠIĆ", "sr-Latn-ME"]);
  });

  it("draws every name the same size, whatever its region", () => {
    const { container } = render(<MapArt />);

    const sizes = new Set(
      [...container.querySelectorAll("text")].map((text) =>
        text.getAttribute("font-size"),
      ),
    );
    expect(sizes.size).toBe(1);
  });

  it("is a picture only, hidden from screen readers", () => {
    const { container } = render(<MapArt />);

    expect(container.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});
