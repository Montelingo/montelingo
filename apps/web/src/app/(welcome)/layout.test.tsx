import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderWithIntl as render } from "@/i18n/testing";

import WelcomeLayout from "./layout";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

describe("WelcomeLayout", () => {
  // In the interface language: <main> inherits <html lang> (ADR 0011).
  it("wraps the page in the main landmark the skip link targets", () => {
    render(
      <WelcomeLayout>
        <h1>Page</h1>
      </WelcomeLayout>,
    );

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main).not.toHaveAttribute("lang");
    expect(main).toContainElement(
      screen.getByRole("heading", { name: "Page" }),
    );
  });

  it("has no site header", () => {
    render(
      <WelcomeLayout>
        <h1>Page</h1>
      </WelcomeLayout>,
    );

    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
  });

  it("offers the language switch before an account exists (#323)", () => {
    render(
      <WelcomeLayout>
        <h1>Page</h1>
      </WelcomeLayout>,
    );

    const languages = screen.getByRole("group", { name: "Jezik" });
    expect(screen.getByRole("button", { name: "English" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(languages).toContainElement(
      screen.getByRole("button", { name: "Crnogorski" }),
    );
  });
});
