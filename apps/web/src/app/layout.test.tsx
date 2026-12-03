import { screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import RootLayout, { metadata, viewport } from "./layout";

// The interface language comes from the NEXT_LOCALE cookie (ADR 0011).
const { cookieValue } = vi.hoisted(() => ({
  cookieValue: { current: undefined as string | undefined },
}));
vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) =>
        name === "NEXT_LOCALE" && cookieValue.current !== undefined
          ? { name, value: cookieValue.current }
          : undefined,
    }),
}));

beforeEach(() => {
  cookieValue.current = undefined;
});

// RootLayout renders <html> and <body>, which Testing Library cannot mount, so
// it is rendered to markup and its body is shown in the test document.
async function renderLayout() {
  const markup = renderToStaticMarkup(
    await RootLayout({ children: <main id="main-content">Page</main> }),
  );
  const page = new DOMParser().parseFromString(markup, "text/html");
  document.body.innerHTML = page.body.innerHTML;
  return page;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("RootLayout", () => {
  // The site pages get the header from (site)/layout.tsx; the learner area
  // is full screen without it.
  it("leaves the header to each section", async () => {
    await renderLayout();

    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("Page");
  });

  it("starts with a link that skips to the page's main content", async () => {
    await renderLayout();

    const skipLink = screen.getAllByRole("link")[0];
    expect(skipLink).toHaveTextContent("Preskoči na sadržaj");
    expect(skipLink).toHaveAttribute("href", "#main-content");
    expect(document.getElementById("main-content")).toBe(
      screen.getByRole("main"),
    );
  });

  it("is in Montenegrin without a language cookie", async () => {
    const page = await renderLayout();

    expect(page.documentElement.getAttribute("lang")).toBe("sr-Latn-ME");
  });

  it("is in English when the grown-up chose it", async () => {
    cookieValue.current = "en";

    const page = await renderLayout();

    expect(page.documentElement.getAttribute("lang")).toBe("en");
    expect(screen.getAllByRole("link")[0]).toHaveTextContent("Skip to content");
  });

  it("ignores a language it does not know", async () => {
    cookieValue.current = "de";

    const page = await renderLayout();

    expect(page.documentElement.getAttribute("lang")).toBe("sr-Latn-ME");
  });

  // Installed on a tablet, the bar is the kid screens' cream and an iPad
  // opens it without Safari's bar (#186).
  it("colours the bar cream and lets iPadOS open it full screen", () => {
    expect(viewport.themeColor).toBe("#FFF7E6");
    expect(metadata.appleWebApp).toEqual({
      capable: true,
      title: "Montelingo",
      statusBarStyle: "default",
    });
  });
});
