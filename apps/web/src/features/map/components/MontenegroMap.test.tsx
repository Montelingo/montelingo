import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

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
      const earl = screen.getByTestId("earl");
      expect(earl).toHaveAttribute("aria-hidden", "true");
      expect(earl).toHaveClass("pointer-events-none");
    },
  );

  it("is not shown when there is no next place", () => {
    const { regions, places } = newAccountMap();
    render(
      <MontenegroMap
        regions={regions}
        places={places.map((place) => ({ ...place, isNext: false }))}
      />,
    );
    expect(screen.queryByTestId("earl")).not.toBeInTheDocument();
  });
});
