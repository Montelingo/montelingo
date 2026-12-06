import { type ApiClient, createApiClient } from "@app/api-client";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type * as Navigation from "next/navigation";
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

import { getCurrentUser } from "@/features/auth/server";
import type * as grownUps from "@/features/grown-ups";
import { GrownUpsGate } from "@/features/grown-ups";

import { getRequestLocale } from "@/i18n/server";
import { renderWithIntl as render } from "@/i18n/testing";

import { errorResponse, serveApi } from "../../test-api";
import GrownUpsPage, { generateMetadata } from "./page";

// next-intl/server runs only in a React Server render.
const intl = vi.hoisted(() => ({ locale: "me" as "me" | "en" }));
vi.mock("next-intl/server", async () =>
  (await import("@/i18n/testing")).nextIntlServerMock(() => intl.locale),
);

// The real loader runs, over a fake API.
const fetchMock = vi.hoisted(() =>
  vi.fn<(request: Request) => Promise<Response>>(),
);
vi.mock("@/lib/api", () => ({
  getApiClient: (): ApiClient =>
    createApiClient({ baseUrl: "http://api.test", fetch: fetchMock }),
}));

// The language switch's save, in the browser.
const { updateAccountLocale } = vi.hoisted(() => ({
  updateAccountLocale: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/features/auth/api/auth-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  updateAccountLocale,
}));
vi.mock("@/lib/locale-cookie", () => ({ writeLocaleCookie: vi.fn() }));

// The account, as auth/me sends it; it needs the request's cookies.
vi.mock("@/features/auth/server", () => ({ getCurrentUser: vi.fn() }));

// The real gate. Most tests swap it once for a stand-in that shows the area
// at once, as if the grown-up had passed it.
vi.mock("@/features/grown-ups", async (importOriginal) => {
  const actual = await importOriginal<typeof grownUps>();
  return { ...actual, GrownUpsGate: vi.fn(actual.GrownUpsGate) };
});

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof Navigation>()),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

let consoleError: MockInstance<typeof console.error>;

beforeEach(() => {
  vi.clearAllMocks();
  serveApi(fetchMock);
  vi.mocked(getCurrentUser).mockResolvedValue({
    id: "user-1",
    email: "sam@family.com",
    createdAt: "2026-11-01T10:00:00Z",
    locale: "me",
  });
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  consoleError.mockRestore();
});

// The page, with the gate already passed.
async function renderArea() {
  vi.mocked(GrownUpsGate).mockImplementationOnce(({ children }) => (
    <>{children}</>
  ));
  return render(await GrownUpsPage());
}

describe("GrownUpsPage", () => {
  it("is titled", async () => {
    expect((await generateMetadata()).title).toBe("Za roditelje");
  });

  it("is titled in English when the interface is", async () => {
    intl.locale = "en";
    try {
      expect((await generateMetadata()).title).toBe("Grown-ups area");
    } finally {
      intl.locale = "me";
    }
  });

  it("shows the gate on load, and not the area behind it", async () => {
    render(await GrownUpsPage());

    expect(
      screen.getByRole("dialog", { name: /^Pritisni i drži broj / }),
    ).toHaveAttribute("open");
    expect(
      screen.queryByRole("heading", { level: 1, name: "Za roditelje" }),
    ).not.toBeInTheDocument();
  });

  it("shows every region with its completed places, and the counts", async () => {
    serveApi(fetchMock, "podgorica-open");

    await renderArea();

    expect(
      screen.getByRole("region", { name: "Napredak: Mia" }),
    ).toHaveTextContent("40 naučenih riječi · 1 naljepnica");
    for (const name of [
      "Obala: 1 od 6 mjesta",
      "Centralna Crna Gora: 0 od 5 mjesta",
      "Sjever i planine: 0 od 6 mjesta",
    ]) {
      expect(screen.getByRole("group", { name })).toBeInTheDocument();
    }
  });

  it("lets the grown-up download the account's data, above Odjavi se", async () => {
    await renderArea();

    const account = screen.getByRole("region", { name: "Nalog" });
    const download = within(account).getByRole("link", {
      name: "Preuzmi podatke",
    });
    expect(download).toHaveAttribute("href", "/api/v1/account/export");
    expect(
      download.compareDocumentPosition(
        within(account).getByRole("button", { name: "Odjavi se" }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("offers the language switch in the account card, saving to the account (#323)", async () => {
    const user = userEvent.setup();
    await renderArea();

    const account = screen.getByRole("region", { name: "Nalog" });
    const languages = within(account).getByRole("group", { name: "Jezik" });
    expect(
      within(languages).getByRole("button", { name: "Crnogorski" }),
    ).toHaveAttribute("aria-pressed", "true");

    await user.click(
      within(languages).getByRole("button", { name: "English" }),
    );

    await waitFor(() => expect(updateAccountLocale).toHaveBeenCalledWith("en"));
  });

  it("shows the account's email, Odjavi se, Obriši nalog, and Back to Ja", async () => {
    await renderArea();

    const account = screen.getByRole("region", { name: "Nalog" });
    expect(account).toHaveTextContent("sam@family.com");
    const signOut = within(account).getByRole("button", { name: "Odjavi se" });
    const deleteAccount = within(account).getByRole("button", {
      name: "Obriši nalog",
    });
    expect(
      signOut.compareDocumentPosition(deleteAccount) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Nazad" })).toHaveAttribute(
      "href",
      "/play/me",
    );
  });

  it("speaks English when the interface is, the region names too (ADR 0011, #324)", async () => {
    serveApi(fetchMock, "podgorica-open");
    intl.locale = "en";
    vi.mocked(getRequestLocale).mockResolvedValue("en");
    try {
      vi.mocked(GrownUpsGate).mockImplementationOnce(({ children }) => (
        <>{children}</>
      ));
      render(await GrownUpsPage(), { locale: "en" });
    } finally {
      intl.locale = "me";
      vi.mocked(getRequestLocale).mockResolvedValue("me");
    }

    expect(
      screen.getByRole("heading", { level: 1, name: "Grown-ups area" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back" })).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Mia’s progress" }),
    ).toHaveTextContent("40 words learned · 1 sticker");
    const coast = screen.getByRole("group", {
      name: "The Coast: 1 of 6 places",
    });
    expect(coast.querySelector("[lang]")).toBeNull();
    const account = screen.getByRole("region", { name: "Account" });
    expect(
      within(account).getByRole("link", { name: "Download data" }),
    ).toHaveAccessibleDescription(
      "A file with the account and every player’s progress (JSON).",
    );
    expect(screen.getByRole("region", { name: "Players" })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Privacy policy" }),
    ).toBeInTheDocument();
  });

  it("links to the privacy policy, behind the gate", async () => {
    await renderArea();

    expect(
      screen.getByRole("link", { name: "Politika privatnosti" }),
    ).toHaveAttribute("href", "/privatnost");
  });

  it("shows the players, with Dodaj, between the progress and the account", async () => {
    serveApi(fetchMock, "new-account", "set-up", 2);

    await renderArea();

    const players = screen.getByRole("region", { name: "Igrači" });
    expect(
      within(players)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Mia", "Istraživač", "Dodaj"]);
    expect(
      within(players).getByRole("button", { name: "Dodaj igrača" }),
    ).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("region")
        .map(
          (region) =>
            region.querySelector("h2")?.textContent ??
            region.getAttribute("aria-label"),
        ),
    ).toEqual(["Napredak: Mia", "Igrači", "Nalog"]);
  });

  it("still shows the area, without the Players card, when the players fail", async () => {
    const api = fetchMock.getMockImplementation();
    fetchMock.mockImplementation((request) =>
      new URL(request.url).pathname === "/api/v1/players" || api === undefined
        ? Promise.resolve(errorResponse(500, "internal_server_error"))
        : api(request),
    );

    await renderArea();

    expect(
      screen.getByRole("region", { name: "Napredak: Mia" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Igrači" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Pokušaj ponovo" }),
    ).not.toBeInTheDocument();
  });

  it("still shows the area when progress fails, with a retry", async () => {
    serveApi(fetchMock, "failed");

    await renderArea();

    expect(
      screen.getByRole("group", { name: "Obala: nije učitano" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Pokušaj ponovo" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["the account", () => vi.mocked(getCurrentUser).mockResolvedValue(null)],
    ["progress", () => serveApi(fetchMock, "signed-out")],
  ])(
    "sends a grown-up whose session ended to sign in, back here, when %s says so",
    async (_, endSession) => {
      endSession();

      await expect(GrownUpsPage()).rejects.toMatchObject({
        digest: expect.stringContaining(
          encodeURIComponent("/play/me/grown-ups"),
        ) as unknown,
      });
    },
  );

  it("has no accessibility violations, at the gate or past it", async () => {
    const gate = render(await GrownUpsPage());
    expect(await axe(gate.container)).toHaveNoViolations();
    gate.unmount();

    const { container } = await renderArea();
    expect(await axe(container)).toHaveNoViolations();
  });
});
