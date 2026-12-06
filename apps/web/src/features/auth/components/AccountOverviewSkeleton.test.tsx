import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { renderWithIntl as render } from "@/i18n/testing";

import { AccountOverviewSkeleton } from "./AccountOverviewSkeleton";

describe("AccountOverviewSkeleton", () => {
  it("announces that the account is loading", () => {
    render(<AccountOverviewSkeleton />);

    expect(screen.getByRole("status")).toHaveTextContent("Učitavam…");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<AccountOverviewSkeleton />);

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("AccountOverviewSkeleton, in English (ADR 0011)", () => {
  it("announces the loading in English", () => {
    render(<AccountOverviewSkeleton />, { locale: "en" });

    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
  });
});
