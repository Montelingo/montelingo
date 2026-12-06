import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { renderWithIntl as render } from "@/i18n/testing";

import { toMapData } from "../model/map-view";
import {
  currentPath,
  newAccountProgress,
  seedRegionDetails,
} from "../test-fixtures";
import { LevelCard } from "./LevelCard";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

// jsdom has no modal dialogs: showModal() and close() open and close it, and
// close() fires `close`, as a browser does.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

const map = toMapData(seedRegionDetails(), newAccountProgress());

function renderAt(url: string, locale: "me" | "en" = "me") {
  window.history.replaceState(null, "", url);
  return render(<LevelCard regions={map.regions} places={map.places} />, {
    locale,
  });
}

afterEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("LevelCard", () => {
  it("shows nothing without a place in the URL", () => {
    renderAt("/play/coast");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens an open place's card, named by the place", () => {
    renderAt("/play/coast?place=budva");

    const card = screen.getByRole("dialog", { name: "Budva" });
    expect(card).toHaveAttribute("open");
    expect(card).toHaveTextContent("Obala · mjesto 1");
  });

  it("shows a new place's three stars, none filled", () => {
    renderAt("/play/coast?place=budva");

    const stars = screen.getByRole("img", { name: "Zvjezdice: 0 od 3" });
    expect(stars.querySelectorAll('[data-filled="true"]')).toHaveLength(0);
    expect(stars.querySelectorAll('[data-filled="false"]')).toHaveLength(3);
  });

  it("fills as many stars as the place has", () => {
    const places = map.places.map((place) =>
      place.id === "budva" ? { ...place, stars: 2 } : place,
    );
    window.history.replaceState(null, "", "/play/coast?place=budva");
    render(<LevelCard regions={map.regions} places={places} />);

    const stars = screen.getByRole("img", { name: "Zvjezdice: 2 od 3" });
    expect(stars.querySelectorAll('[data-filled="true"]')).toHaveLength(2);
  });

  it("leads Kreni! into the place", () => {
    renderAt("/play/coast?place=budva");

    expect(screen.getByRole("link", { name: "Kreni!" })).toHaveAttribute(
      "href",
      "/play/coast/budva",
    );
  });

  it.each([
    ["a locked place", "kotor"],
    ["an unknown place", "atlantis"],
  ])("ignores %s in the URL", (_case, id) => {
    renderAt(`/play/coast?place=${id}`);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes by going back, when it was opened on this page", async () => {
    const user = userEvent.setup();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    window.history.replaceState(null, "", "/play/coast");
    window.history.pushState(
      { levelCardOpenedHere: true },
      "",
      "/play/coast?place=budva",
    );
    render(<LevelCard regions={map.regions} places={map.places} />);

    await user.click(screen.getByRole("button", { name: "Zatvori" }));

    // One Back then leaves the page: the card added no entry of its own.
    expect(back).toHaveBeenCalledOnce();
    back.mockRestore();
  });

  it("closes a card opened by a link by dropping only the place", async () => {
    const user = userEvent.setup();
    renderAt("/play/coast?place=budva&from=link");

    await user.click(screen.getByRole("button", { name: "Zatvori" }));

    expect(currentPath()).toBe("/play/coast?from=link");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("has no accessibility violations", async () => {
    const { container } = renderAt("/play/coast?place=budva");

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("LevelCard, in English (ADR 0011)", () => {
  it("is in English, only the place's name marked Montenegrin", () => {
    renderAt("/play?place=budva", "en");

    const dialog = screen.getByRole("dialog", { name: "Budva" });
    const line = within(dialog).getByText(
      (_, element) =>
        element?.tagName === "SPAN" &&
        element.textContent === "Obala · place 1",
    );
    // The region's name is in the interface language (#324).
    expect(line.closest("[lang]")).toBeNull();
    expect(line.querySelector("[lang]")).toBeNull();
    expect(
      within(dialog).getByRole("heading", { name: "Budva" }),
    ).toHaveAttribute("lang", "sr-Latn-ME");
    expect(
      within(dialog).getByRole("button", { name: "Close" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("link", { name: "Let’s go!" }),
    ).toBeInTheDocument();
  });
});
