import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import OfflinePage, { dynamic } from "./page";

describe("OfflinePage", () => {
  it("is built once, for everyone, so the service worker can keep it", () => {
    expect(dynamic).toBe("force-static");
  });

  it("shows the offline screen", () => {
    render(<OfflinePage />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Nema interneta" }),
    ).toBeInTheDocument();
  });
});
