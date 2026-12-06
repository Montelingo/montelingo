import { type ApiClient, createApiClient } from "@app/api-client";
import type * as Navigation from "next/navigation";
import { screen, within } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";
import { axe } from "vitest-axe";

import { getRequestLocale } from "@/i18n/server";
import { renderWithIntl as render } from "@/i18n/testing";

import PlayPage, { generateMetadata } from "./page";
import { errorResponse, serveApi } from "./test-api";

// next-intl/server runs only in a React Server render.
const intl = vi.hoisted(() => ({ locale: "me" as "me" | "en" }));
vi.mock("next-intl/server", async () =>
  (await import("@/i18n/testing")).nextIntlServerMock(() => intl.locale),
);

// The real loaders run, over a fake API.
const fetchMock = vi.hoisted(() =>
  vi.fn<(request: Request) => Promise<Response>>(),
);
vi.mock("@/lib/api", () => ({
  getApiClient: (): ApiClient =>
    createApiClient({ baseUrl: "http://api.test", fetch: fetchMock }),
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof Navigation>()),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => window.location.pathname,
  // The URL as it is now, like Next.js, whose router follows
  // history.replaceState().
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

// Puts the page's URL in the browser, which useSearchParams() reads.
function visit(path: string, { notice }: { notice?: string | string[] } = {}) {
  const query = new URLSearchParams();
  for (const value of [notice ?? []].flat()) {
    query.append("notice", value);
  }
  const search = query.toString();
  window.history.replaceState(
    null,
    "",
    search === "" ? path : `${path}?${search}`,
  );
}

async function renderPage(searchParams: { notice?: string | string[] } = {}) {
  visit("/play", searchParams);
  return render(
    await PlayPage({ searchParams: Promise.resolve(searchParams) }),
  );
}

let consoleError: MockInstance<typeof console.error>;

beforeEach(() => {
  vi.clearAllMocks();
  serveApi(fetchMock);
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  consoleError.mockRestore();
  window.history.replaceState(null, "", "/");
});

describe("PlayPage", () => {
  it("is titled", async () => {
    expect((await generateMetadata()).title).toBe("Mapa");
  });

  it("shows the three regions in order, with only the coast open for a new account", async () => {
    await renderPage();

    expect(
      screen.getByRole("heading", { level: 1, name: "Mapa" }),
    ).toBeInTheDocument();
    const regions = within(
      screen.getByRole("group", { name: "Mapa Crne Gore" }),
    ).getAllByRole("link");
    expect(regions.map((link) => link.getAttribute("aria-label"))).toEqual([
      "Obala, otvoreno",
      "Centralna Crna Gora, zaključano",
      "Sjever i planine, zaključano",
    ]);
    expect(regions[0]).toHaveAttribute("href", "/play/coast");
  });

  it("names the regions in English on an English map, unmarked (#324)", async () => {
    intl.locale = "en";
    vi.mocked(getRequestLocale).mockResolvedValue("en");
    try {
      visit("/play", {});
      render(await PlayPage({ searchParams: Promise.resolve({}) }), {
        locale: "en",
      });
    } finally {
      intl.locale = "me";
      vi.mocked(getRequestLocale).mockResolvedValue("me");
    }

    const coast = screen.getByRole("link", { name: /^The Coast, / });
    expect(coast).toHaveAttribute("href", "/play/coast");
    expect(coast.querySelector("[lang]")).toBeNull();
    expect(
      screen.getByRole("link", { name: /^The Heartland, / }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^The Wild North, / }),
    ).toBeInTheDocument();
  });

  it("says why the learner was sent back from a locked region", async () => {
    await renderPage({ notice: "region-locked" });

    expect(
      screen.getByText(
        "Ta regija još nije otvorena. Istražuj otvorena mjesta da stigneš do nje.",
      ),
    ).toBeVisible();
  });

  it.each<[string, string | string[]]>([
    ["an unknown notice", "account-deleted"],
    ["free text", "Your account is locked"],
    ["a repeated parameter", ["region-locked", "region-locked"]],
  ])("shows no notice for %s", async (_case, notice) => {
    await renderPage({ notice });

    expect(screen.queryByText(/isn’t open yet/)).not.toBeInTheDocument();
    expect(
      screen.queryByText("Your account is locked"),
    ).not.toBeInTheDocument();
  });

  it("still shows the regions when progress fails, with a retry", async () => {
    serveApi(fetchMock, "failed");

    await renderPage();

    expect(
      screen.getByRole("link", { name: "Obala, nije učitano" }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByRole("button", { name: "Pokušaj ponovo" }),
    ).toBeInTheDocument();
  });

  it("sends a learner whose session ended mid-visit to sign in", async () => {
    serveApi(fetchMock, "signed-out");

    // The real redirect(): sign-in returns to the map by default.
    await expect(
      PlayPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toMatchObject({
      digest: expect.stringContaining(";/sign-in;") as unknown,
    });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("sends a child whose profile is not set up to the setup first", async () => {
    serveApi(fetchMock, "new-account", "not-set-up");

    await expect(
      PlayPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toMatchObject({
      digest: expect.stringContaining(";/play/welcome;") as unknown,
    });
  });

  it("lets a failed region list reach the error boundary", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(errorResponse(500, "internal_server_error")),
    );

    await expect(
      PlayPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow();
  });

  it("has no accessibility violations", async () => {
    const { container } = await renderPage({ notice: "region-locked" });

    expect(await axe(container)).toHaveNoViolations();
  });
});
