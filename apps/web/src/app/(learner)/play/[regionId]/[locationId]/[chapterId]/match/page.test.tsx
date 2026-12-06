import { type ApiClient, createApiClient } from "@app/api-client";
import type * as Navigation from "next/navigation";
import { act, fireEvent, screen, within } from "@testing-library/react";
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
import { stubAudio } from "@/lib/test-audio";

import { serveApi } from "../../../../test-api";
import MatchPage, { generateMetadata } from "./page";

// next-intl/server runs only in a React Server render.
vi.mock("next-intl/server", async () =>
  (await import("@/i18n/testing")).nextIntlServerMock(),
);

// The real gate runs, over the fake API in play/test-api.ts. With Podgorica
// open, its chapters are: "Kod kuće" (match available, no pictures),
// "Povrće i ručak" (match available, with pictures), and "U kuhinji" and
// "U vrtiću" (match locked).
const fetchMock = vi.hoisted(() =>
  vi.fn<(request: Request) => Promise<Response>>(),
);
vi.mock("@/lib/api", () => ({
  getApiClient: (): ApiClient =>
    createApiClient({ baseUrl: "http://api.test", fetch: fetchMock }),
}));
// The game saves its result from the browser, to the same fake API.
vi.mock("@/lib/browser-api", () => ({
  getBrowserApiClient: (): ApiClient =>
    createApiClient({ baseUrl: "http://web.test", fetch: fetchMock }),
}));

// Like Next.js, redirect() and notFound() throw, so nothing after them runs.
const navigation = vi.hoisted(() => ({
  redirect: vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  }),
  notFound: vi.fn((): never => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  // The page's client side saves the result and refreshes the router (#136).
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof Navigation>()),
  ...navigation,
}));

function pageProps(regionId: string, locationId: string, chapterId: string) {
  return { params: Promise.resolve({ regionId, locationId, chapterId }) };
}

async function renderPage(chapterId: string) {
  return render(await MatchPage(pageProps("central", "podgorica", chapterId)));
}

/**
 * Every round solved, by the word the picture is named for, the result saved,
 * and "Bravo!" settled. The timers are faked from here, so axe's stay real.
 */
async function playToBravo() {
  vi.useFakeTimers();
  for (;;) {
    const game = screen.queryByRole("group", { name: "Spoji riječ i sliku" });
    if (game === null) {
      break;
    }
    const word = within(game).getByRole("img").getAttribute("aria-label");
    fireEvent.click(within(game).getByRole("button", { name: word ?? "" }));
    await act(() => vi.runOnlyPendingTimersAsync());
  }
  await act(() => vi.runAllTimersAsync());
}

let consoleError: MockInstance<typeof console.error>;

beforeEach(() => {
  vi.clearAllMocks();
  serveApi(fetchMock, "podgorica-open");
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("MatchPage", () => {
  it("shows the match game of a chapter whose game the server opened", async () => {
    await renderPage("podgorica-vegetables");

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Spoji riječi: Povrće i ručak",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Spoji riječ i sliku" }),
    ).toBeInTheDocument();
    // A picture, and three of the chapter's words to pick from.
    expect(
      within(
        screen.getByRole("group", { name: "Spoji riječ i sliku" }),
      ).getAllByRole("button"),
    ).toHaveLength(3);
    expect(navigation.redirect).not.toHaveBeenCalled();
    expect(navigation.notFound).not.toHaveBeenCalled();
  });

  it("plays the right word's recording, which the chapter's words carry (#407)", async () => {
    const audio = stubAudio();
    await renderPage("podgorica-vegetables");
    const game = screen.getByRole("group", { name: "Spoji riječ i sliku" });
    const word = within(game).getByRole("img").getAttribute("aria-label");

    fireEvent.click(within(game).getByRole("button", { name: word ?? "" }));

    const number = word?.replace("riječ ", "").padStart(4, "0");
    expect(audio.played).toEqual([`/media/words/${number}.mp3`]);
  });

  it("leads to the map with Otvorio se put! when the game finishes the place (#371)", async () => {
    serveApi(fetchMock, "podgorica-last-game");
    await renderPage("podgorica-vegetables");

    await playToBravo();

    expect(
      screen.getByRole("link", { name: "Otvorio se put!" }),
    ).toHaveAttribute("href", "/play");
  });

  it("offers no Otvorio se put! while the place has other activities left", async () => {
    await renderPage("podgorica-vegetables");

    await playToBravo();

    expect(screen.getByRole("heading", { name: /^Bravo/ })).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Otvorio se put!" }),
    ).not.toBeInTheDocument();
  });

  it("titles the chapter in the interface language, unmarked (#324)", async () => {
    vi.mocked(getRequestLocale).mockResolvedValue("en");
    try {
      await renderPage("podgorica-vegetables");
    } finally {
      vi.mocked(getRequestLocale).mockResolvedValue("me");
    }

    const heading = screen.getByRole("heading", {
      level: 1,
      name: /Vegetables and lunch$/,
    });
    expect(heading.querySelector("[lang]")).toBeNull();
  });

  it("shows the lock message, not the game, for a locked game opened by URL", async () => {
    await renderPage("podgorica-kitchen");

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Spoji riječi: U kuhinji",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Prvo pogledaj lekciju. Onda možeš igrati."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Pogledaj lekciju" }),
    ).toHaveAttribute(
      "href",
      "/play/central/podgorica/podgorica-kitchen/lesson",
    );
    expect(
      screen.queryByRole("group", { name: "Spoji riječ i sliku" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(navigation.redirect).not.toHaveBeenCalled();
  });

  it("says the game did not load, and shows no game, when progress has no state for the chapter", async () => {
    serveApi(fetchMock, "podgorica-open-without-chapters");

    await renderPage("podgorica-vegetables");

    expect(
      screen.getByText("Ova igra se nije učitala. Nešto nije u redu kod nas."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Nazad na mjesto" }),
    ).toHaveAttribute("href", "/play/central/podgorica");
    expect(
      screen.queryByRole("group", { name: "Spoji riječ i sliku" }),
    ).not.toBeInTheDocument();
  });

  it("says the pictures are coming, rather than show an empty screen, for an open game without enough pictures", async () => {
    await renderPage("podgorica-home");

    expect(
      screen.getByText("Slike za ovu igru stižu uskoro."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Nazad na mjesto" }),
    ).toHaveAttribute("href", "/play/central/podgorica");
    expect(
      screen.queryByRole("group", { name: "Spoji riječ i sliku" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["an unknown chapter", "central", "podgorica", "atlantis"],
    ["another place's chapter", "central", "podgorica", "budva-beach"],
    ["an unknown place", "central", "atlantis", "podgorica-home"],
    ["a place under the wrong region", "coast", "podgorica", "podgorica-home"],
  ])(
    "renders the not-found page for %s",
    async (_case, regionId, locationId, chapterId) => {
      await expect(
        MatchPage(pageProps(regionId, locationId, chapterId)),
      ).rejects.toThrow("NEXT_NOT_FOUND");

      expect(navigation.redirect).not.toHaveBeenCalled();
    },
  );

  it("renders the not-found page for a game the chapter's state does not list", async () => {
    // Progress lists only `memory` for "Povrće i ručak".
    const serve = fetchMock.getMockImplementation();
    if (serve === undefined) {
      throw new Error("serveApi() set no implementation");
    }
    fetchMock.mockImplementation(async (request) => {
      const response = await serve(request);
      if (new URL(request.url).pathname !== "/api/v1/progress") {
        return response;
      }
      const body = (await response.json()) as {
        chapters: { id: string; games: { id: string }[] }[];
      };
      return Response.json({
        ...body,
        chapters: body.chapters.map((chapter) => ({
          ...chapter,
          games: chapter.games.filter(({ id }) => id !== "match"),
        })),
      });
    });

    await expect(
      MatchPage(pageProps("central", "podgorica", "podgorica-vegetables")),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(navigation.redirect).not.toHaveBeenCalled();
  });

  it("sends a game in a locked place back to the place's region, which says why", async () => {
    await expect(
      MatchPage(pageProps("coast", "kotor", "kotor-old-town")),
    ).rejects.toThrow("NEXT_REDIRECT");

    expect(navigation.redirect).toHaveBeenCalledWith(
      "/play/coast?notice=location-locked",
    );
  });

  it("sends a learner whose session ended to sign in, then back to the game", async () => {
    serveApi(fetchMock, "signed-out");

    await expect(
      MatchPage(pageProps("central", "podgorica", "podgorica-vegetables")),
    ).rejects.toThrow("NEXT_REDIRECT");

    expect(navigation.redirect).toHaveBeenCalledTimes(1);
    expect(navigation.redirect).toHaveBeenCalledWith(
      "/sign-in?next=%2Fplay%2Fcentral%2Fpodgorica%2Fpodgorica-vegetables%2Fmatch",
    );
    expect(consoleError).not.toHaveBeenCalled();
  });

  it.each(["podgorica-vegetables", "podgorica-kitchen"])(
    "has no accessibility violations (%s)",
    async (chapterId) => {
      const { container } = await renderPage(chapterId);

      expect(await axe(container)).toHaveNoViolations();
    },
  );
});

describe("generateMetadata", () => {
  it("titles the page with the game and the chapter", async () => {
    await expect(
      generateMetadata(pageProps("central", "podgorica", "podgorica-home")),
    ).resolves.toEqual({ title: "Spoji riječi: Kod kuće" });
  });

  it("renders the not-found page for an unknown chapter", async () => {
    await expect(
      generateMetadata(pageProps("central", "podgorica", "atlantis")),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
