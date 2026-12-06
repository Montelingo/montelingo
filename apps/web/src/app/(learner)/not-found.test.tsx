import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { renderWithIntl as render } from "@/i18n/testing";

import LearnerNotFound from "./not-found";

describe("LearnerNotFound", () => {
  it("leads back to the map", () => {
    render(<LearnerNotFound />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Nismo našli tu stranicu.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Idi na mapu" })).toHaveAttribute(
      "href",
      "/play",
    );
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<LearnerNotFound />);

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("LearnerNotFound, in English (ADR 0011)", () => {
  it("leads back to the map in English", () => {
    render(<LearnerNotFound />, { locale: "en" });

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "We couldn’t find that page.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Let’s go back to your map.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Go to your map" }),
    ).toHaveAttribute("href", "/play");
  });
});
