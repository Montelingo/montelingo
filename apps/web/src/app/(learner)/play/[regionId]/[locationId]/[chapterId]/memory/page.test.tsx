import { type ApiClient, createApiClient } from "@app/api-client";
import type * as Navigation from "next/navigation";
import { act, fireEvent, screen } from "@testing-library/react";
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
import MemoryPage, { generateMetadata } from "./page";

// next-intl/server runs only in a React Server render.
vi.mock("next-intl/server", async () =>
  (await import("@/i18n/testing")).nextIntlServerMock(),
);

// The real gate runs, over the fake API in play/test-api.ts. With Podgorica
// open, its chapters are: "Kod kuće" (memory completed, no pictures),
// "Povrće i ručak" (memory available, with pictures), and "U kuhinji" and
// "U vrtiću" (memory locked).
const fetchMock = vi.hoisted(() =>
  vi.fn<(request: Request) => Promise<Response>>(),
);
vi.mock("@/lib/api", () => ({
  getApiClient: (): ApiClient =>
    createApiClient({ baseUrl: "http://api.test", fetch: fetchMock }),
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
  return render(await MemoryPage(pageProps("central", "podgorica", chapterId)));
}

/**
 * Every pair of the board found, and "Bravo!" settled. Math.random just under
 * 1 leaves the deal unshuffled, so cards 1 and 2 are a pair, 3 and 4, and so
 * on. The timers are faked from here, so axe's stay real.
 */
function playToBravo() {
  vi.useFakeTimers();
  const cards = screen.getAllByRole("button", { name: /^karta \d+/ });
  for (const card of cards) {
    fireEvent.click(card);
  }
  act(() => {
    vi.runAllTimers();
  });
}

type ApiGame = { id: string; state: string };

/** Progress with Match, in every chapter, as `match()` makes it, or left out. */
function withMatch(match: () => ApiGame | null) {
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
      chapters: { id: string; games: ApiGame[] }[];
    };
    return Response.json({
      ...body,
      chapters: body.chapters.map((chapter) => ({
        ...chapter,
        games: chapter.games.flatMap((game) => {
          if (game.id !== "match") {
            return [game];
          }
          const replaced = match();
          return replaced === null ? [] : [replaced];
        }),
      })),
    });
  });
}

let consoleError: MockInstance<typeof console.error>;

beforeEach(() => {
  vi.clearAllMocks();
  serveApi(fetchMock, "podgorica-open");
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(Math, "random").mockReturnValue(0.999);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("MemoryPage", () => {
  it("shows the memory game of a chapter whose game the server opened", async () => {
    await renderPage("podgorica-vegetables");

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Memorija: Povrće i ručak",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Memorija" })).toBeInTheDocument();
    // Six pairs, dealt face down from the chapter's ten pictures.
    expect(
      screen.getAllByRole("button", { name: /^karta \d+, licem dolje$/ }),
    ).toHaveLength(12);
    expect(navigation.redirect).not.toHaveBeenCalled();
    expect(navigation.notFound).not.toHaveBeenCalled();
  });

  it("plays a found pair's recording, which the chapter's words carry (#407)", async () => {
    const audio = stubAudio();
    await renderPage("podgorica-vegetables");
    const [first, second] = screen.getAllByRole("button", {
      name: /^karta \d+/,
    });

    if (first === undefined || second === undefined) {
      throw new Error("no cards");
    }

    fireEvent.click(first);
    fireEvent.click(second);

    const number = /riječ (\d+)/
      .exec(first.textContent ?? "")?.[1]
      ?.padStart(4, "0");
    expect(audio.played).toEqual([`/media/words/${number}.mp3`]);
  });

  it("leads on from Bravo! to the chapter's Match, which the server opened (#372)", async () => {
    await renderPage("podgorica-vegetables");

    playToBravo();

    expect(screen.getByRole("link", { name: "Spoji riječi" })).toHaveAttribute(
      "href",
      "/play/central/podgorica/podgorica-vegetables/match",
    );
  });

  it("offers no Match from Bravo! while the server has Match locked", async () => {
    withMatch(() => ({ id: "match", state: "locked" }));
    await renderPage("podgorica-vegetables");

    playToBravo();

    expect(
      screen.queryByRole("link", { name: "Spoji riječi" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nazad na mjesto" })).toHaveClass(
      "bg-kid-yellow",
    );
  });

  it("offers no Match from Bravo! when the chapter's state does not list it", async () => {
    withMatch(() => null);
    await renderPage("podgorica-vegetables");

    playToBravo();

    expect(
      screen.queryByRole("link", { name: "Spoji riječi" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nazad na mjesto" })).toHaveClass(
      "bg-kid-yellow",
    );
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
      screen.getByRole("heading", { level: 1, name: "Memorija: U kuhinji" }),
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
      screen.queryByRole("group", { name: "Memorija" }),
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
      screen.queryByRole("group", { name: "Memorija" }),
    ).not.toBeInTheDocument();
  });

  it("says the pictures are coming, rather than show an empty board, for an open game without enough pictures", async () => {
    await renderPage("podgorica-home");

    expect(
      screen.getByText("Slike za ovu igru stižu uskoro."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Nazad na mjesto" }),
    ).toHaveAttribute("href", "/play/central/podgorica");
    expect(
      screen.queryByRole("group", { name: "Memorija" }),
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
        MemoryPage(pageProps(regionId, locationId, chapterId)),
      ).rejects.toThrow("NEXT_NOT_FOUND");

      expect(navigation.redirect).not.toHaveBeenCalled();
    },
  );

  it("renders the not-found page for a game the chapter's state does not list", async () => {
    // Progress lists only `match` for "Povrće i ručak".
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
          games: chapter.games.filter(({ id }) => id !== "memory"),
        })),
      });
    });

    await expect(
      MemoryPage(pageProps("central", "podgorica", "podgorica-vegetables")),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(navigation.redirect).not.toHaveBeenCalled();
  });

  it("sends a game in a locked place back to the place's region, which says why", async () => {
    await expect(
      MemoryPage(pageProps("coast", "kotor", "kotor-old-town")),
    ).rejects.toThrow("NEXT_REDIRECT");

    expect(navigation.redirect).toHaveBeenCalledWith(
      "/play/coast?notice=location-locked",
    );
  });

  it("sends a learner whose session ended to sign in, then back to the game", async () => {
    serveApi(fetchMock, "signed-out");

    await expect(
      MemoryPage(pageProps("central", "podgorica", "podgorica-vegetables")),
    ).rejects.toThrow("NEXT_REDIRECT");

    expect(navigation.redirect).toHaveBeenCalledTimes(1);
    expect(navigation.redirect).toHaveBeenCalledWith(
      "/sign-in?next=%2Fplay%2Fcentral%2Fpodgorica%2Fpodgorica-vegetables%2Fmemory",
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
    ).resolves.toEqual({ title: "Memorija: Kod kuće" });
  });

  it("renders the not-found page for an unknown chapter", async () => {
    await expect(
      generateMetadata(pageProps("central", "podgorica", "atlantis")),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
