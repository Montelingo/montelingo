import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { renderWithIntl as render } from "@/i18n/testing";

import { type MapData, toMapData } from "../model/map-view";
import { type MapNotice, withMapNotice } from "../model/notices";
import {
  advanceTimers,
  newAccountProgress,
  NO_COUNTS,
  seedRegionDetails,
  tap,
} from "../test-fixtures";
import { MapHome } from "./MapHome";
import { MESSAGE_HIDE_DELAY_MS } from "./use-hide-message";

// A locked place's message, whose names are their own <Word> spans: matched
// by its whole text, on the span the status region shows.
function lockedMessage(text: string) {
  return (_: string, element: Element | null) =>
    element?.tagName === "SPAN" &&
    element.parentElement?.getAttribute("role") === "status" &&
    element.textContent === text;
}

const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));

// useSearchParams() returns the URL as it is now, like Next.js, whose router
// follows history.replaceState().
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const newAccount = toMapData(seedRegionDetails(), newAccountProgress());
const failed = toMapData(seedRegionDetails(), { status: "error" });
// Progress answered, but without an entry for the north.
const uncovered = toMapData(seedRegionDetails(), {
  status: "ready",
  progress: {
    regions: [
      { id: "coast", state: "available" },
      { id: "central", state: "locked" },
    ],
    locations: [{ id: "budva", state: "available", stars: 0 }],
    chapters: [],
    counts: NO_COUNTS,
  },
});

function renderHome(
  map: MapData = newAccount,
  notice: MapNotice | null = null,
) {
  // The page shows a notice it read from its URL.
  const path = "/play";
  window.history.replaceState(
    null,
    "",
    notice === null ? path : withMapNotice(path, notice),
  );
  return render(<MapHome {...map} notice={notice} />);
}

function theMap() {
  return screen.getByRole("group", { name: "Mapa Crne Gore" });
}

afterEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("MapHome", () => {
  it("is headed as the learner's map", () => {
    renderHome();

    expect(
      screen.getByRole("heading", { level: 1, name: "Mapa" }),
    ).toBeInTheDocument();
  });

  it("shows every region on the map, only the coast open for a new account", () => {
    renderHome();

    const regions = within(theMap()).getAllByRole("link");
    expect(regions.map((link) => link.getAttribute("aria-label"))).toEqual([
      "Obala, otvoreno",
      "Centralna Crna Gora, zaključano",
      "Sjever i planine, zaključano",
    ]);
    expect(regions[0]).toHaveAttribute("href", "/play/coast");
    expect(regions[1]).not.toHaveAttribute("href");
    expect(regions[1]).toHaveAttribute("aria-disabled", "true");
  });

  it("opens an open region by its link, through the router", async () => {
    const user = userEvent.setup();
    renderHome();

    await user.click(
      within(theMap()).getByRole("link", { name: "Obala, otvoreno" }),
    );

    expect(router.push).toHaveBeenCalledWith("/play/coast");
  });

  it("says why a locked region will not open, every time it is tapped", async () => {
    const user = userEvent.setup();
    renderHome();
    const central = within(theMap()).getByRole("link", {
      name: "Centralna Crna Gora, zaključano",
    });

    await user.click(central);
    await user.click(central);

    expect(router.push).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        lockedMessage(
          "Put za Centralnu Crnu Goru još nije otvoren. Prvo završi Budvu.",
        ),
      ),
    ).toBeVisible();
  });

  it("says it from the keyboard too, to screen readers, through its status region (#373)", async () => {
    const user = userEvent.setup();
    renderHome();
    within(theMap())
      .getByRole("link", { name: "Sjever i planine, zaključano" })
      .focus();

    await user.keyboard("{Enter}");

    expect(router.push).not.toHaveBeenCalled();
    const frame = theMap().parentElement;
    if (frame === null) {
      throw new Error("Expected the map in its frame.");
    }
    expect(within(frame).getByRole("status")).toHaveTextContent(
      "Put za Sjever i planine još nije otvoren. Prvo završi Budvu.",
    );
  });

  describe("hiding its messages", () => {
    const centralLocked =
      "Put za Centralnu Crnu Goru još nije otvoren. Prvo završi Budvu.";
    const northLocked =
      "Put za Sjever i planine još nije otvoren. Prvo završi Budvu.";
    const regionNotice =
      "Ta regija još nije otvorena. Istražuj otvorena mjesta da stigneš do nje.";

    function link(name: string) {
      return within(theMap()).getByRole("link", { name });
    }

    // The map's own status region, beside it.
    function mapStatus() {
      const frame = theMap().parentElement;
      if (frame === null) {
        throw new Error("Expected the map in its frame.");
      }
      return within(frame).getByRole("status");
    }

    function noticeText() {
      return screen.queryByText(regionNotice, { selector: "p" });
    }

    // A notice from the URL is announced, and can hide, a moment after mount.
    function announceNotices() {
      advanceTimers(100);
    }

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("hides a locked region's message after a few seconds, keeping its status region", () => {
      renderHome();

      tap(link("Centralna Crna Gora, zaključano"));
      advanceTimers(MESSAGE_HIDE_DELAY_MS - 1);
      expect(screen.getByText(lockedMessage(centralLocked))).toBeVisible();
      advanceTimers(1);

      expect(
        screen.queryByText(lockedMessage(centralLocked)),
      ).not.toBeInTheDocument();
      expect(mapStatus()).toBeEmptyDOMElement();
    });

    it("hides it at a tap anywhere, and that tap does nothing else", () => {
      renderHome();

      tap(link("Centralna Crna Gora, zaključano"));
      tap(link("Obala, otvoreno"));

      expect(
        screen.queryByText(lockedMessage(centralLocked)),
      ).not.toBeInTheDocument();
      expect(router.push).not.toHaveBeenCalled();
      // The next tap is an ordinary one again.
      tap(link("Obala, otvoreno"));
      expect(router.push).toHaveBeenCalledWith("/play/coast");
    });

    it("hides it at a tap on the empty map", () => {
      renderHome();

      tap(link("Centralna Crna Gora, zaključano"));
      tap(theMap());

      expect(
        screen.queryByText(lockedMessage(centralLocked)),
      ).not.toBeInTheDocument();
    });

    it("replaces it with another locked region's, which starts the delay again", () => {
      renderHome();

      tap(link("Centralna Crna Gora, zaključano"));
      advanceTimers(MESSAGE_HIDE_DELAY_MS - 1000);
      tap(link("Sjever i planine, zaključano"));

      expect(
        screen.queryByText(lockedMessage(centralLocked)),
      ).not.toBeInTheDocument();
      expect(mapStatus()).toHaveTextContent(northLocked);
      advanceTimers(MESSAGE_HIDE_DELAY_MS - 1);
      expect(screen.getByText(lockedMessage(northLocked))).toBeVisible();
      advanceTimers(1);
      expect(
        screen.queryByText(lockedMessage(northLocked)),
      ).not.toBeInTheDocument();
    });

    it("says it anew when the same region is tapped again", () => {
      renderHome();
      const central = link("Centralna Crna Gora, zaključano");

      tap(central);
      const first = screen.getByText(lockedMessage(centralLocked));
      tap(central);

      expect(screen.getByText(lockedMessage(centralLocked))).not.toBe(first);
      expect(mapStatus().children).toHaveLength(1);
    });

    it("says it again after it has hidden", () => {
      renderHome();
      const central = link("Centralna Crna Gora, zaključano");

      tap(central);
      advanceTimers(MESSAGE_HIDE_DELAY_MS);
      tap(central);

      expect(screen.getByText(lockedMessage(centralLocked))).toBeVisible();
    });

    it("lets the keyboard through", () => {
      renderHome();

      tap(link("Centralna Crna Gora, zaključano"));
      fireEvent.keyDown(link("Obala, otvoreno"), { key: "Enter" });

      expect(router.push).toHaveBeenCalledWith("/play/coast");
    });

    it("hides the notice from the URL after a few seconds", () => {
      renderHome(newAccount, "region-locked");
      announceNotices();

      advanceTimers(MESSAGE_HIDE_DELAY_MS - 1);
      expect(noticeText()).toBeVisible();
      advanceTimers(1);

      expect(noticeText()).not.toBeInTheDocument();
    });

    it("says why a locked region will not open while the notice shows", () => {
      renderHome(newAccount, "region-locked");
      announceNotices();

      tap(link("Centralna Crna Gora, zaključano"));

      expect(screen.getByText(lockedMessage(centralLocked))).toBeVisible();
      expect(noticeText()).toBeVisible();
    });

    it("keeps the retry until it is tapped away, and lets it work while other messages show", () => {
      renderHome(failed, "region-locked");
      tap(link("Obala, nije učitano"));
      // Progress failed, so there is no next place to name.
      const lockedCoast = "Put za Obalu još nije otvoren.";
      announceNotices();
      const retry = screen.getByRole("button", { name: "Pokušaj ponovo" });

      tap(retry);

      expect(router.refresh).toHaveBeenCalledTimes(1);
      expect(screen.getByText(lockedMessage(lockedCoast))).toBeVisible();
      expect(noticeText()).toBeVisible();

      advanceTimers(MESSAGE_HIDE_DELAY_MS * 10);
      expect(
        screen.queryByText(lockedMessage(lockedCoast)),
      ).not.toBeInTheDocument();
      expect(noticeText()).not.toBeInTheDocument();
      expect(retry).toBeVisible();

      tap(theMap());
      expect(retry).not.toBeInTheDocument();
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
  });

  it("shows no place to open on the whole map, only regions", () => {
    renderHome();

    expect(
      within(theMap()).queryByRole("link", { name: /^Budva/ }),
    ).not.toBeInTheDocument();
  });

  it("leads Back out of the learner area", () => {
    renderHome();

    expect(screen.getByRole("link", { name: "Nazad" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("shows the next place's region, stars and hearts in the top bar", () => {
    renderHome();

    expect(
      screen.getByRole("group", { name: "Obala: 0 od 6 mjesta" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Zvjezdice: 0" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Srca: 0" })).toBeInTheDocument();
  });

  // One switch for the device (#397): pressed while sound is on.
  it("turns the sound off and on again with the sound button", async () => {
    const user = userEvent.setup();
    renderHome();
    const sound = screen.getByRole("button", { name: "Zvuk" });
    expect(sound).toHaveAttribute("aria-pressed", "true");

    await user.click(sound);
    expect(sound).toHaveAttribute("aria-pressed", "false");
    expect(localStorage.getItem("montelingo-sound")).toBe("off");

    await user.click(sound);
    expect(sound).toHaveAttribute("aria-pressed", "true");
  });

  it("shows the server's total of stars in the top bar", () => {
    renderHome({ ...newAccount, stars: 7 });

    expect(
      screen.getByRole("group", { name: "Zvjezdice: 7" }),
    ).toHaveTextContent("7");
  });

  it("shows the server's hearts in the top bar", () => {
    renderHome({ ...newAccount, hearts: 3 });

    expect(screen.getByRole("group", { name: "Srca: 3" })).toHaveTextContent(
      "3",
    );
  });

  it("shows a dash for the stars and hearts, never a wrong 0, when progress failed", () => {
    renderHome(failed);

    for (const name of ["Zvjezdice: nije učitano", "Srca: nije učitano"]) {
      expect(screen.getByRole("group", { name })).toHaveTextContent("–");
    }
  });

  it("lists the regions in the side panel, the locked ones only as locked", () => {
    renderHome();

    const panel = screen.getByRole("complementary", { name: "Regije" });
    expect(within(panel).getByRole("link", { name: /Obala/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(panel).getByText("0 od 6 mjesta")).toBeInTheDocument();
    expect(within(panel).getAllByText("Još zaključano")).toHaveLength(2);
  });

  it("shows the placeholder explorer until the profile is set up", () => {
    renderHome();

    const panel = screen.getByRole("complementary", { name: "Regije" });
    expect(within(panel).getByText("Istraživač")).toBeInTheDocument();
  });

  it("shows the child's name and title once the profile is set up", () => {
    renderHome({
      ...newAccount,
      explorer: {
        name: "Mia",
        avatar: "owl",
        ageBand: "5-6",
      },
    });

    const panel = screen.getByRole("complementary", { name: "Regije" });
    expect(within(panel).getByText("Mia")).toBeInTheDocument();
    expect(
      within(panel).getByText("Istraživač · 5–6 godina"),
    ).toBeInTheDocument();
    expect(
      panel.querySelector('img[src="/learner/avatar-owl.svg"]'),
    ).not.toBeNull();
  });

  it("opens the next stop's level card from its play button", () => {
    renderHome();

    // Once in the side panel and once above the bottom nav: CSS shows one.
    for (const play of screen.getAllByRole("link", { name: "Otvori: Budva" })) {
      expect(play).toHaveAttribute("href", "/play/coast?place=budva");
    }
  });

  it("has the map tab current, with Riječi a link to the words", () => {
    renderHome();
    const nav = screen.getByRole("navigation", { name: "Glavni meni" });

    expect(within(nav).getByRole("link", { name: "Mapa" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: "Riječi" })).toHaveAttribute(
      "href",
      "/play/words",
    );
  });

  it("shows no notice and no retry when there is nothing to say", () => {
    renderHome();

    expect(
      screen.queryByRole("button", { name: "Pokušaj ponovo" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(
        "Ta regija još nije otvorena. Istražuj otvorena mjesta da stigneš do nje.",
      ),
    ).not.toBeInTheDocument();
  });

  it("says why the learner was sent back from a locked region", () => {
    renderHome(newAccount, "region-locked");

    expect(
      screen.getByText(
        "Ta regija još nije otvorena. Istražuj otvorena mjesta da stigneš do nje.",
      ),
    ).toBeVisible();
  });

  it("offers a retry when progress could not be read, still showing the regions", () => {
    renderHome(failed);

    expect(
      within(theMap()).getByRole("link", { name: "Obala, nije učitano" }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByRole("button", { name: "Pokušaj ponovo" }),
    ).toBeVisible();
  });

  it("offers the same retry when progress has no state for a region", () => {
    renderHome(uncovered);

    expect(
      within(theMap()).getByRole("link", {
        name: "Sjever i planine, učitava se",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Pokušaj ponovo" }),
    ).toBeVisible();
  });

  it.each<[string, MapData, MapNotice | null]>([
    ["a new account", newAccount, null],
    ["a notice", newAccount, "region-locked"],
    ["failed progress", failed, null],
  ])("has no accessibility violations for %s", async (_case, map, notice) => {
    const { container } = renderHome(map, notice);

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("MapHome, in English (ADR 0011)", () => {
  it("names its menu, panel and counters in English", () => {
    window.history.replaceState(null, "", "/play");
    render(<MapHome {...newAccount} notice={null} />, { locale: "en" });

    const menu = screen.getByRole("navigation", { name: "Main menu" });
    expect(
      within(menu)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Map", "Words", "Prizes", "Me"]);
    expect(
      screen.getByRole("complementary", { name: "Regions" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Still locked")).toHaveLength(2);
    expect(screen.getByRole("group", { name: /^Stars: / })).toBeInTheDocument();
    expect(screen.getAllByText("Next stop").length).toBeGreaterThan(0);
  });
});
