import { StarIcon } from "@heroicons/react/24/solid";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TILE_STATE_STYLES, TileBadge, type TileState } from "./TileBadge";

const STATES = Object.keys(TILE_STATE_STYLES) as TileState[];

describe("TileBadge", () => {
  it.each(STATES)(
    "draws %s with its words and an icon, never colour alone",
    (state) => {
      const { container } = render(<TileBadge state={state} label="Words" />);

      expect(screen.getByText("Words")).toBeInTheDocument();
      expect(container.querySelector("svg")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
    },
  );

  it("draws every state in its own colours, from the kid palette", () => {
    const badges = STATES.map((state) => TILE_STATE_STYLES[state].badge);

    expect(new Set(badges).size).toBe(STATES.length);
    for (const badge of badges) {
      expect(badge).toMatch(/\bbg-kid-/);
      expect(badge).toMatch(/\btext-kid-/);
    }
  });

  it("takes another icon in place of the state's", () => {
    const { container } = render(
      <TileBadge state="completed" label="All done" Icon={StarIcon} />,
    );

    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelector("svg path")?.getAttribute("d")).toBe(
      render(<StarIcon />)
        .container.querySelector("path")
        ?.getAttribute("d"),
    );
  });
});
