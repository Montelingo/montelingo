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

  it("is a picture only, hidden from screen readers", () => {
    const { container } = render(<MapArt />);

    expect(container.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});
