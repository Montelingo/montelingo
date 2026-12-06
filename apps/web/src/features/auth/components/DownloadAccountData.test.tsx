import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { renderWithIntl as render } from "@/i18n/testing";

import { DownloadAccountData } from "./DownloadAccountData";

function link() {
  return screen.getByRole("link", { name: "Preuzmi podatke" });
}

describe("DownloadAccountData", () => {
  it("is a plain link to the export, through the same-origin proxy", () => {
    render(<DownloadAccountData />);

    expect(link()).toHaveAttribute("href", "/api/v1/account/export");
  });

  it("says what the file holds, announced with the link", () => {
    render(<DownloadAccountData />);

    expect(link()).toHaveAccessibleDescription(
      "Fajl sa nalogom i napretkom svih igrača (JSON).",
    );
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<DownloadAccountData />);

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("DownloadAccountData, in English (ADR 0011)", () => {
  it("names the link and the file in English", () => {
    render(<DownloadAccountData />, { locale: "en" });

    expect(
      screen.getByRole("link", { name: "Download data" }),
    ).toHaveAccessibleDescription(
      "A file with the account and every player’s progress (JSON).",
    );
  });
});
