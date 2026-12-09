import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { OfflineScreen } from "./OfflineScreen";

const reloadDocument = vi.hoisted(() => vi.fn());

vi.mock("@/lib/navigation", () => ({ reloadDocument }));

beforeEach(() => {
  reloadDocument.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("OfflineScreen", () => {
  it("says, in Montenegrin, that the screen needs the internet", () => {
    const { container } = render(<OfflineScreen />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Nema interneta" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Ovaj ekran treba internet. Čim se veza vrati, otvoriće se sam.",
      ),
    ).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute("lang", "sr-Latn-ME");
  });

  it("shows Earl, the guide eagle, as a picture a screen reader skips", () => {
    const { container } = render(<OfflineScreen />);

    const picture = container.querySelector("svg");
    expect(picture).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("tries the page again on the button", async () => {
    render(<OfflineScreen />);

    await userEvent.click(
      screen.getByRole("button", { name: "Pokušaj ponovo" }),
    );

    expect(reloadDocument).toHaveBeenCalledTimes(1);
  });

  it("loads the page again by itself once the network is back", () => {
    render(<OfflineScreen />);
    expect(reloadDocument).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("online"));

    expect(reloadDocument).toHaveBeenCalledTimes(1);
  });

  it("stays while the browser still says it is offline", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<OfflineScreen />);

    // Chromium can fire it as a navigation leaves the page (#219): a reload
    // then would cancel that navigation.
    window.dispatchEvent(new Event("online"));

    expect(reloadDocument).not.toHaveBeenCalled();
  });

  it("stops listening once it is gone", () => {
    const { unmount } = render(<OfflineScreen />);
    unmount();

    window.dispatchEvent(new Event("online"));

    expect(reloadDocument).not.toHaveBeenCalled();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<OfflineScreen />);

    expect(await axe(container)).toHaveNoViolations();
  });
});
