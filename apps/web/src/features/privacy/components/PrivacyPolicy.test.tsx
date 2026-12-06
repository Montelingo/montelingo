import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "@/i18n/testing";

import { PrivacyPolicy } from "./PrivacyPolicy";

// A version whose English text is not written yet.
vi.mock("../model/policy-text", () => ({
  policyText: () => ({
    Text: () => <h2>Ko je odgovoran za lične podatke?</h2>,
    isFallback: true,
  }),
}));

describe("PrivacyPolicy", () => {
  it("shows the Montenegrin text, marked as such, when there is no English", () => {
    renderWithIntl(<PrivacyPolicy locale="en" />, { locale: "en" });

    expect(
      screen.getByRole("heading", { level: 1, name: "Privacy policy" }),
    ).not.toHaveAttribute("lang");
    expect(
      screen
        .getByRole("heading", {
          level: 2,
          name: "Ko je odgovoran za lične podatke?",
        })
        .closest("[lang]"),
    ).toHaveAttribute("lang", "sr-Latn-ME");
  });
});
