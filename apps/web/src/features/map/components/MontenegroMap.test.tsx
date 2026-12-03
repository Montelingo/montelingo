import { act, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderWithIntl as render } from "@/i18n/testing";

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
    async (focusRegionId) => {
      const { regions, places } = newAccountMap();
      render(
        <MontenegroMap
          regions={regions}
          places={places}
          focusRegionId={focusRegionId}
        />,
      );
      // He appears on the first frame, once the page is interactive.
      const earl = await screen.findByTestId("earl");
      expect(earl).toHaveAttribute("aria-hidden", "true");
      expect(earl).toHaveClass("pointer-events-none");
      // No place is remembered on a first visit, so he stands there.
      expect(earl).toHaveAttribute("data-phase", "resting");
    },
  );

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
