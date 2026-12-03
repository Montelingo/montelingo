import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Word } from "./Word";

describe("Word", () => {
  it("marks a taught word as Montenegrin, whatever the screen's language", () => {
    render(
      <p lang="en">
        Find the <Word className="font-bold">riba</Word>!
      </p>,
    );

    const word = screen.getByText("riba");
    expect(word).toHaveAttribute("lang", "sr-Latn-ME");
    expect(word).toHaveClass("font-bold");
  });
});
