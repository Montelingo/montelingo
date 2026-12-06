import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { getRequestLocale } from "@/i18n/server";
import { renderWithIntl } from "@/i18n/testing";

import PrivacyPage, { generateMetadata } from "./page";

// next-intl/server runs only in a React Server render.
const intl = vi.hoisted(() => ({ locale: "me" as "me" | "en" }));
vi.mock("next-intl/server", async () =>
  (await import("@/i18n/testing")).nextIntlServerMock(() => intl.locale),
);
// The interface language, which the page reads from the cookie.
vi.mock("@/i18n/server", () => ({ getRequestLocale: vi.fn() }));

async function renderPage(locale: "me" | "en") {
  intl.locale = locale;
  vi.mocked(getRequestLocale).mockResolvedValue(locale);
  return renderWithIntl(await PrivacyPage(), { locale });
}

describe("PrivacyPage", () => {
  beforeEach(() => {
    intl.locale = "me";
  });

  describe("in Montenegrin", () => {
    it("is titled", async () => {
      expect((await generateMetadata()).title).toBe("Politika privatnosti");
    });

    it("shows the approved text, in force from December 2026", async () => {
      await renderPage("me");

      expect(
        screen.getByRole("heading", { level: 1, name: "Politika privatnosti" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Važi od decembra 2026.")).toBeInTheDocument();
    });

    it("covers what the policy must, under the title, in order", async () => {
      await renderPage("me");

      expect(
        screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
      ).toEqual([
        "Ko je odgovoran za lične podatke?",
        "Koje podatke koristimo i zašto?",
        "Na kom osnovu obrađujemo podatke?",
        "Ko obrađuje podatke u naše ime?",
        "Kolačići i igra bez interneta",
        "Koliko dugo čuvamo podatke?",
        "Kako da preuzmete ili obrišete podatke?",
        "Koja su vaša prava?",
        "Izmjene politike privatnosti",
      ]);
    });

    it("sets the data beside its purpose, in a table with headers", async () => {
      await renderPage("me");

      expect(
        screen.getAllByRole("columnheader").map((th) => th.textContent),
      ).toEqual(["Podaci", "Svrha"]);
      expect(screen.getAllByRole("row")).toHaveLength(6);
    });

    it("links the privacy contact and Resend's agreements", async () => {
      await renderPage("me");

      for (const link of screen.getAllByRole("link", {
        name: "info@ckdkomovi.com",
      })) {
        expect(link).toHaveAttribute("href", "mailto:info@ckdkomovi.com");
      }
      expect(
        screen.getByRole("link", { name: "Resendov ugovor o obradi podataka" }),
      ).toHaveAttribute("href", "https://resend.com/legal/dpa");
    });

    it("has no translation notice", async () => {
      await renderPage("me");

      expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    });
  });

  describe("in English", () => {
    it("is titled", async () => {
      intl.locale = "en";

      expect((await generateMetadata()).title).toBe("Privacy policy");
    });

    it("shows the English text, under the same headings", async () => {
      await renderPage("en");

      expect(
        screen.getByRole("heading", { level: 1, name: "Privacy policy" }),
      ).toBeInTheDocument();
      expect(
        screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
      ).toEqual([
        "Who is responsible for personal data?",
        "What data do we use, and why?",
        "On what basis do we process data?",
        "Who processes data on our behalf?",
        "Cookies and playing offline",
        "How long do we keep data?",
        "How can you download or delete data?",
        "What are your rights?",
        "Changes to this privacy policy",
      ]);
      expect(
        screen.getAllByRole("columnheader").map((th) => th.textContent),
      ).toEqual(["Data", "Purpose"]);
    });

    it("says the translation awaits review", async () => {
      await renderPage("en");

      expect(screen.getByRole("complementary")).toHaveTextContent(
        "Translation awaiting review.",
      );
    });

    it("is not marked as Montenegrin", async () => {
      await renderPage("en");

      expect(screen.getByRole("main")).not.toHaveAttribute("lang");
      expect(
        screen.getByRole("article").querySelector("[lang]"),
      ).not.toBeInTheDocument();
    });
  });

  it.each(["me", "en"] as const)(
    "has no accessibility violations (%s)",
    async (locale) => {
      const { container } = await renderPage(locale);

      expect(await axe(container)).toHaveNoViolations();
    },
  );
});
