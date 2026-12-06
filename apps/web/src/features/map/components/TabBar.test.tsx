import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { renderWithIntl as render } from "@/i18n/testing";

import { TabBar } from "./TabBar";

const { usePathname } = vi.hoisted(() => ({
  usePathname: vi.fn<() => string>(),
}));
vi.mock("next/navigation", () => ({ usePathname }));

function renderAt(pathname: string, locale?: "me" | "en") {
  usePathname.mockReturnValue(pathname);
  return render(<TabBar />, { locale });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("TabBar", () => {
  it.each([
    ["/play", "Mapa"],
    ["/play/coast", "Mapa"],
    ["/play/words", "Riječi"],
    ["/play/prizes", "Nagrade"],
    ["/play/me", "Ja"],
  ])("on %s, puts %s on the yellow chip", (pathname, current) => {
    renderAt(pathname);

    const nav = screen.getByRole("navigation", { name: "Glavni meni" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Mapa",
      "Riječi",
      "Nagrade",
      "Ja",
    ]);
    expect(
      links
        .filter((link) => link.getAttribute("aria-current") === "page")
        .map((link) => link.textContent),
    ).toEqual([current]);
  });

  it("links each tab to its screen", () => {
    renderAt("/play/me");

    expect(
      screen
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Mapa", "/play"],
      ["Riječi", "/play/words"],
      ["Nagrade", "/play/prizes"],
      ["Ja", "/play/me"],
    ]);
  });

  it.each([
    "/play/coast/budva",
    "/play/coast/budva/budva-beach/memory",
    "/play/words/memory",
    "/play/me/grown-ups",
    "/play/offline",
  ])("is not on %s, which is not a tab's screen", (pathname) => {
    renderAt(pathname);

    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("names its tabs in English", () => {
    renderAt("/play/words", "en");

    const nav = screen.getByRole("navigation", { name: "Main menu" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Map", "Words", "Prizes", "Me"]);
  });

  it("has no accessibility violations", async () => {
    const { container } = renderAt("/play");

    expect(await axe(container)).toHaveNoViolations();
  });
});
