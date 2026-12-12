import { act, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { IntlTestProvider, renderWithIntl as render } from "@/i18n/testing";

import { toMapData } from "../model/map-view";
import { newAccountProgress, seedRegionDetails } from "../test-fixtures";
import { MontenegroMap } from "./MontenegroMap";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

function newAccountMap() {
  return toMapData(seedRegionDetails(), newAccountProgress());
}

describe("MontenegroMap's guide eagle, Earl", () => {
  it.each([null, "coast"])(
    "stands at the next place, hidden from screen readers (view %s)",
    (focusRegionId) => {
      const { regions, places } = newAccountMap();
      render(
        <MontenegroMap
          regions={regions}
          places={places}
          focusRegionId={focusRegionId}
        />,
      );
      // He is drawn from the first render, so the server draws him too.
      const earl = screen.getByTestId("earl");
      expect(earl).toHaveAttribute("aria-hidden", "true");
      expect(earl).toHaveClass("pointer-events-none");
      // No place is remembered on a first visit, so he stands there.
      expect(earl).toHaveAttribute("data-phase", "resting");
    },
  );

  it("is in the server's HTML, so a reload does not blink him out", () => {
    const { regions, places } = newAccountMap();
    const html = renderToString(
      <IntlTestProvider>
        <MontenegroMap regions={regions} places={places} />
      </IntlTestProvider>,
    );
    expect(html).toContain('data-testid="earl"');
  });

  it("is not shown when there is no next place", async () => {
    const { regions, places } = newAccountMap();
    render(
      <MontenegroMap
        regions={regions}
        places={places.map((place) => ({ ...place, isNext: false }))}
      />,
    );
    // Past the first frame, when he would appear.
    await act(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => resolve());
        }),
    );
    expect(screen.queryByTestId("earl")).not.toBeInTheDocument();
  });
});

// The region drawn with its buildings and decorations (#405). The art is
// images with no role, so the test reads their files.
describe("MontenegroMap's buildings", () => {
  /** The regions whose buildings and decorations are drawn. */
  function regionsWithArt(container: HTMLElement): string[] {
    const files = Array.from(container.querySelectorAll("image")).map(
      (image) => image.getAttribute("href") ?? "",
    );
    const places = files.flatMap(
      (file) => /^\/maps\/places-(\w+)\.svg\?v=\w+$/.exec(file)?.[1] ?? [],
    );
    const decorations = files.flatMap(
      (file) => /^\/maps\/decorations-(\w+)\.svg\?v=\w+$/.exec(file)?.[1] ?? [],
    );
    expect(decorations).toEqual(places);
    return places;
  }

  it("draws the current region's buildings on the whole map, and only those", () => {
    const { regions, places } = newAccountMap();

    const { container } = render(
      <MontenegroMap regions={regions} places={places} />,
    );

    expect(regionsWithArt(container)).toEqual(["coast"]);
  });

  it("draws the next place's region, wherever it is", () => {
    const { regions, places } = newAccountMap();
    const central = places.find(({ regionId }) => regionId === "central");

    const { container } = render(
      <MontenegroMap
        regions={regions.map((region) =>
          region.id === "central" ? { ...region, state: "active" } : region,
        )}
        places={places.map((place) => ({
          ...place,
          isNext: place.id === central?.id,
        }))}
      />,
    );

    expect(regionsWithArt(container)).toEqual(["central"]);
  });

  it("keeps the current region's towns as dots, and its tap to the region", () => {
    const { regions, places } = newAccountMap();

    const { container } = render(
      <MontenegroMap regions={regions} places={places} />,
    );

    const coastPlaces = places.filter(({ regionId }) => regionId === "coast");
    expect(
      coastPlaces.map(({ id }) =>
        container.querySelector(`[data-place="${id}"]`),
      ),
    ).not.toContain(null);
    expect(screen.getByRole("link", { name: /^Obala/ })).toHaveAttribute(
      "href",
      "/play/coast",
    );
  });

  it("draws no buildings when every region is under fog", () => {
    const { regions, places } = newAccountMap();

    const { container } = render(
      <MontenegroMap
        regions={regions.map((region) => ({ ...region, state: "locked" }))}
        places={places.map((place) => ({ ...place, isNext: false }))}
      />,
    );

    expect(regionsWithArt(container)).toEqual([]);
  });

  it("draws the zoomed region's buildings on its own screen", () => {
    const { regions, places } = newAccountMap();

    const { container } = render(
      <MontenegroMap regions={regions} places={places} focusRegionId="coast" />,
    );

    expect(regionsWithArt(container)).toEqual(["coast"]);
  });
});

// An open or finished place shows only its building and name, no marker
// (#409): no number, no check, no disc. A closed place keeps its lock. Only
// the accessible name tells open and finished apart.
describe("MontenegroMap's open and finished places", () => {
  function coastWithBudva(state: "completed" | "available") {
    const { regions, places } = newAccountMap();
    return {
      regions,
      places: places.map((place) =>
        place.id === "budva"
          ? { ...place, state, isNext: state === "available" }
          : place,
      ),
    };
  }

  function placeLink(name: string) {
    return within(screen.getByRole("group", { name: "Mjesta" })).getByRole(
      "link",
      { name: new RegExp(`^${name},`) },
    );
  }

  it.each([
    ["completed", "Budva, završeno"],
    ["available", "Budva, otvoreno, sljedeće mjesto"],
  ] as const)(
    "draws a %s place with its name only, no marker",
    (state, accessibleName) => {
      render(
        <MontenegroMap {...coastWithBudva(state)} focusRegionId="coast" />,
      );

      const link = placeLink("Budva");
      expect(link).toHaveAccessibleName(accessibleName);
      // The name pill's text is the only text, and nothing is round.
      expect(
        Array.from(link.querySelectorAll("text")).map((t) => t.textContent),
      ).toEqual(["BUDVA"]);
      expect(link.querySelector("circle")).not.toBeInTheDocument();
      expect(link.querySelector("path")).not.toBeInTheDocument();
    },
  );

  it("keeps the lock on a closed place", () => {
    render(
      <MontenegroMap {...coastWithBudva("available")} focusRegionId="coast" />,
    );

    const kotor = placeLink("Kotor");
    expect(kotor).toHaveAccessibleName("Kotor, zaključano");
    expect(kotor.querySelector("circle")).toBeInTheDocument();
    expect(kotor.querySelector("path")).toBeInTheDocument();
  });

  it("draws a finished place exactly like an open one", () => {
    const { rerender } = render(
      <MontenegroMap {...coastWithBudva("completed")} focusRegionId="coast" />,
    );
    const finished = placeLink("Budva").innerHTML;

    rerender(
      <MontenegroMap {...coastWithBudva("available")} focusRegionId="coast" />,
    );

    expect(placeLink("Budva").innerHTML).toBe(finished);
  });
});
