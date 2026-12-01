import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { OfflineScreen } from "./OfflineScreen";

const reloadDocument = vi.hoisted(() => vi.fn());

vi.mock("@/lib/navigation", () => ({ reloadDocument }));

describe("OfflineScreen", () => {
  it("says the screen needs the internet, and tries the page again", async () => {
    render(<OfflineScreen />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Nema interneta" }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Pokušaj ponovo" }),
    );

    expect(reloadDocument).toHaveBeenCalledTimes(1);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<OfflineScreen />);

    expect(await axe(container)).toHaveNoViolations();
  });
});
