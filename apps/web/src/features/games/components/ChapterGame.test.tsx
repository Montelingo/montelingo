import { createApiClient } from "@app/api-client";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { endNavigation } from "@/lib/navigation-progress";

import { renderWithIntl as render } from "@/i18n/testing";

import type { MatchWord } from "../model/match";
import { ChapterGame } from "./ChapterGame";
import { RIGHT_DELAY_MS, SETTLE_DELAY_MS } from "./MatchGame";

const fetchMock = vi.hoisted(() =>
  vi.fn<(request: Request) => Promise<Response>>(),
);
vi.mock("@/lib/browser-api", () => ({
  getBrowserApiClient: () =>
    createApiClient({ baseUrl: "http://web.test", fetch: fetchMock }),
}));

const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const PLACE_HREF = "/play/coast/budva";
const BUDVA = { id: "budva", name: "Budva" };
const TEXTS = ["more", "plaža", "pijesak", "sunce"];
const WORDS: MatchWord[] = TEXTS.map((text, index) => ({
  id: `word-${index + 1}`,
  text,
  imageUrl: `/media/words/000${index + 1}.webp`,
  imageUrl512: `/media/words/000${index + 1}-512.webp`,
}));
// Keeps every round in order, each with its word first (see MatchGame.test).
const NO_SHUFFLE = () => 0.999;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function errorResponse(status: number, code: string): Response {
  return jsonResponse(status, {
    error: { code, message: code, request_id: "req-1", details: null },
  });
}

function saved({ heartEarned = false } = {}): Response {
  return jsonResponse(200, {
    id: "na-plazi",
    lesson: "done",
    games: [
      { id: "memory", state: "available" },
      { id: "match", state: "completed" },
    ],
    heart_earned: heartEarned,
  });
}

function resultPosts(gameId: string) {
  const url = `http://web.test/api/v1/chapters/na-plazi/games/${gameId}/result`;
  return fetchMock.mock.calls.filter(
    ([request]) => request.method === "POST" && request.url === url,
  );
}

/** Advances the timers and lets a save's promise settle. */
async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function retryButton() {
  return screen.queryByRole("button", { name: "Pokušaj ponovo" });
}

function getRetryButton() {
  return screen.getByRole("button", { name: "Pokušaj ponovo" });
}

/** Taps the round's right word: an unshuffled round offers it first. */
async function solveRound() {
  const game = screen.getByRole("group", { name: "Spoji riječ i sliku" });
  const [right] = within(game).getAllByRole("button");
  if (right === undefined) {
    throw new Error("no options");
  }
  fireEvent.click(right);
  await wait(RIGHT_DELAY_MS);
}

function bravo() {
  return screen.queryByRole("heading", { name: /^Bravo/ });
}

/** Every round solved, and "Bravo!" settled. */
async function playMatchToBravo({ finishesPlace = false } = {}) {
  const view = render(
    <ChapterGame
      gameId="match"
      chapterId="na-plazi"
      place={BUDVA}
      words={WORDS}
      placeHref={PLACE_HREF}
      finishesPlace={finishesPlace}
      random={NO_SHUFFLE}
    />,
  );
  for (let round = 0; round < TEXTS.length; round += 1) {
    await solveRound();
  }
  await wait(SETTLE_DELAY_MS);
  return view;
}

describe("ChapterGame", () => {
  beforeEach(() => {
    // Here, not after each test: unmounting a test's screen refreshes.
    vi.clearAllMocks();
    vi.useFakeTimers();
    fetchMock.mockImplementation(() => Promise.resolve(saved()));
  });

  afterEach(() => {
    endNavigation();
    vi.useRealTimers();
  });

  it("records the game when the child completes it, and refreshes when they leave", async () => {
    const { unmount } = await playMatchToBravo();

    expect(bravo()).toBeVisible();
    expect(resultPosts("match")).toHaveLength(1);
    expect(retryButton()).toBeNull();
    // Not on this screen: a Back that lands mid-way would drop the refresh.
    expect(router.refresh).not.toHaveBeenCalled();

    unmount();

    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("shows +1 srce on Bravo when the replay earned a heart (ADR 0009)", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(saved({ heartEarned: true })),
    );
    await playMatchToBravo();
    await wait(200);

    // Drawn for the eye, and said once in its status line.
    expect(screen.getByText("+1 srce", { selector: "p" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("+1 srce");
  });

  it("says nothing about hearts when the save earned none", async () => {
    await playMatchToBravo();
    await wait(200);

    expect(screen.queryByText(/src/)).toBeNull();
  });

  it("records the game once, however often it is played again", async () => {
    await playMatchToBravo();

    fireEvent.click(screen.getByRole("button", { name: "Igraj ponovo" }));
    for (let round = 0; round < TEXTS.length; round += 1) {
      await solveRound();
    }

    expect(bravo()).toBeVisible();
    expect(resultPosts("match")).toHaveLength(1);
  });

  it("keeps a failed save on the Bravo screen, and saves on retry", async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(errorResponse(503, "service_unavailable")),
    );
    const { unmount } = await playMatchToBravo();

    expect(bravo()).toBeVisible();
    expect(
      screen.getByText("Ovo još nije sačuvano.", { selector: "p" }),
    ).toBeVisible();
    expect(router.replace).not.toHaveBeenCalled();

    fireEvent.click(getRetryButton());
    await wait(0);

    expect(resultPosts("match")).toHaveLength(2);
    expect(screen.getByText("Sačuvano!", { selector: "p" })).toBeVisible();
    expect(retryButton()).toBeNull();
    expect(bravo()).toBeVisible();

    unmount();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps offering the retry while it keeps failing", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(errorResponse(500, "internal_error")),
    );
    await playMatchToBravo();

    fireEvent.click(getRetryButton());
    await wait(0);

    expect(resultPosts("match")).toHaveLength(2);
    expect(retryButton()).not.toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByText("Ovo još nije sačuvano.", { selector: "p" }),
    ).toBeVisible();
  });

  it("returns to the place's screen on a 409", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(errorResponse(409, "game_locked")),
    );
    await playMatchToBravo();

    expect(router.replace).toHaveBeenCalledWith(PLACE_HREF);
    expect(retryButton()).toBeNull();
  });

  it("leads to the map with Otvorio se put! once the game that finishes the place is saved (#371)", async () => {
    await playMatchToBravo({ finishesPlace: true });

    expect(
      screen.getByRole("link", { name: "Otvorio se put!" }),
    ).toHaveAttribute("href", "/play");
  });

  it("offers no Otvorio se put! until the save is in, then after the retry saves", async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(errorResponse(503, "service_unavailable")),
    );
    await playMatchToBravo({ finishesPlace: true });

    expect(
      screen.queryByRole("link", { name: "Otvorio se put!" }),
    ).not.toBeInTheDocument();

    fireEvent.click(getRetryButton());
    await wait(0);

    expect(
      screen.getByRole("link", { name: "Otvorio se put!" }),
    ).toHaveAttribute("href", "/play");
  });

  it("offers no Otvorio se put! for a game that does not finish the place", async () => {
    await playMatchToBravo();

    expect(
      screen.queryByRole("link", { name: "Otvorio se put!" }),
    ).not.toBeInTheDocument();
  });

  it("gives the place's sticker and its stars once the game that finishes it is saved", async () => {
    const { container } = await playMatchToBravo({ finishesPlace: true });

    expect(screen.getByText("Nova naljepnica")).toBeVisible();
    expect(screen.getByText("Budva")).toBeVisible();
    expect(screen.getByText("+3 zvjezdice")).toBeVisible();
    expect(
      container.querySelector('image[href^="/maps/places/budva.svg"]'),
    ).not.toBeNull();
  });

  it("gives no sticker until the save is in, then after the retry saves", async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(errorResponse(503, "service_unavailable")),
    );
    await playMatchToBravo({ finishesPlace: true });

    expect(screen.queryByText("Nova naljepnica")).not.toBeInTheDocument();

    fireEvent.click(getRetryButton());
    await wait(0);

    expect(screen.getByText("Nova naljepnica")).toBeVisible();
  });

  it("gives no sticker for a game that does not finish the place", async () => {
    await playMatchToBravo();

    expect(screen.queryByText("Nova naljepnica")).not.toBeInTheDocument();
  });

  it("records the memory game under its own id", async () => {
    render(
      <ChapterGame
        gameId="memory"
        chapterId="na-plazi"
        place={BUDVA}
        words={WORDS}
        placeHref={PLACE_HREF}
        random={NO_SHUFFLE}
      />,
    );
    // Unshuffled, cards 1 and 2 are a pair, then 3 and 4, and so on.
    const cards = within(
      screen.getByRole("group", { name: "Memorija" }),
    ).getAllByRole("button");
    for (const card of cards) {
      fireEvent.click(card);
    }
    await wait(0);

    expect(resultPosts("memory")).toHaveLength(1);
    expect(resultPosts("match")).toHaveLength(0);
  });
});
