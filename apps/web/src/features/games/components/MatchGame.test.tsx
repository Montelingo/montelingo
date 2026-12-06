import {
  act,
  cleanup,
  fireEvent,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { stubImageDecode } from "@/components/ui/test-image-decode";
import { CONTENT_LANG } from "@/features/map/edge";

import { IntlTestProvider, renderWithIntl as render } from "@/i18n/testing";
import { setSoundOn } from "@/lib/sound-setting";
import { type AudioStub, stubAudio } from "@/lib/test-audio";

import { SOUND_LIMIT_MS } from "../hooks/use-right-word-sound";

import type { MatchWord } from "../model/match";
import {
  MatchGame,
  type MatchGameProps,
  RIGHT_DELAY_MS,
  SETTLE_DELAY_MS,
} from "./MatchGame";

// "Na plaži" (Budva, words 1–6), each with its picture: six rounds.
const TEXTS = ["More", "plaža", "pijesak", "sunce", "talas", "obala"];

function makeWords(): MatchWord[] {
  return TEXTS.map((text, index) => {
    const number = String(index + 1).padStart(4, "0");
    return {
      id: `word-${index + 1}`,
      text,
      imageUrl: `/media/words/${number}.webp`,
      imageUrl512: `/media/words/${number}-512.webp`,
    };
  });
}

// Fisher–Yates swaps item i with item ⌊random · (i + 1)⌋: just under 1 keeps
// every item where it is. The rounds then come in the words' order, and each
// offers its word first, then the first two others: round 1 is "more" with
// "plaža" and "pijesak", round 2 "plaža" with "more" and "pijesak".
const NO_SHUFFLE = () => 0.999;

const PLACE_HREF = "/play/coast/budva";

/**
 * A random source that keeps drawing, as `Math.random` does: the server's
 * render and the browser's hydration each take the next numbers from it, so
 * they deal differently, as they do in production.
 */
function drawingRandom(): () => number {
  let seed = 42;
  return () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };
}

/**
 * The game as a full page load gets it: its server HTML, then hydrated in the
 * browser. Returns the page and the hydration's recoverable errors.
 */
function hydrate(element: ReactElement) {
  const container = document.createElement("div");
  container.innerHTML = renderToString(
    <IntlTestProvider>{element}</IntlTestProvider>,
  );
  document.body.append(container);
  const onRecoverableError = vi.fn();
  let root: Root | undefined;
  act(() => {
    root = hydrateRoot(
      container,
      <IntlTestProvider>{element}</IntlTestProvider>,
      { onRecoverableError },
    );
  });
  return {
    container,
    onRecoverableError,
    cleanUp() {
      act(() => {
        root?.unmount();
      });
      container.remove();
    },
  };
}

function renderGame(props: Partial<MatchGameProps> = {}) {
  return render(
    <MatchGame
      words={makeWords()}
      placeHref={PLACE_HREF}
      random={NO_SHUFFLE}
      {...props}
    />,
  );
}

function picture() {
  return within(game()).getByRole("img");
}

function game() {
  return screen.getByRole("group", { name: "Spoji riječ i sliku" });
}

function options() {
  return within(game()).getAllByRole("button");
}

function option(name: string) {
  return within(game()).getByRole("button", { name });
}

function dots() {
  return screen.getByTestId("match-dots").children;
}

function bravo() {
  return screen.queryByRole("heading", { name: /^Bravo/ });
}

function playAgain() {
  return screen.getByRole("button", { name: "Igraj ponovo" });
}

function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** Tap the round's right word (an unshuffled round offers it first). */
function solveRound() {
  const [right] = options();
  if (right === undefined) {
    throw new Error("no options");
  }
  fireEvent.click(right);
  wait(RIGHT_DELAY_MS);
}

/** Every round solved, and "Bravo!" settled. */
function playToBravo() {
  for (let round = 0; round < TEXTS.length; round += 1) {
    solveRound();
  }
  wait(SETTLE_DELAY_MS);
}

describe("MatchGame", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows a picture and three words, the right one among them", () => {
    renderGame();

    expect(picture()).toHaveAccessibleName("More");
    expect(picture().querySelector("img")).toHaveAttribute(
      "src",
      "/media/words/0001.webp",
    );
    expect(options().map((button) => button.textContent)).toEqual([
      "more",
      "plaža",
      "pijesak",
    ]);
  });

  it("writes the words in lowercase, in the content's language", () => {
    renderGame();

    expect(option("more")).toBeVisible();
    expect(option("more")).toHaveAttribute("lang", "sr-Latn-ME");
    expect(picture()).toHaveAttribute("lang", "sr-Latn-ME");
  });

  it("sets a wrong word aside, and stays on the picture to pick again", () => {
    renderGame();

    fireEvent.click(option("plaža"));
    wait(RIGHT_DELAY_MS);

    expect(picture()).toHaveAccessibleName("More");
    expect(option("plaža")).toHaveAttribute("aria-disabled", "true");
    expect(option("plaža")).toHaveClass(
      "opacity-40",
      "motion-safe:animate-wiggle",
    );
    expect(option("more")).toHaveAttribute("aria-disabled", "false");
    expect(screen.getByRole("status")).toHaveTextContent("Pokušaj ponovo.");
    expect(dots()[0]).toHaveAttribute("data-current", "true");
  });

  it("takes no tap on a word set aside", () => {
    renderGame();
    fireEvent.click(option("plaža"));

    fireEvent.click(option("plaža"));
    fireEvent.click(option("more"));

    expect(screen.getByRole("status")).toHaveTextContent("Tačno!");
  });

  it("shows the right word a moment, then the next picture", () => {
    renderGame();

    fireEvent.click(option("more"));
    expect(screen.getByRole("status")).toHaveTextContent("Tačno!");
    expect(picture()).toHaveAccessibleName("More");
    for (const button of options()) {
      expect(button).toHaveAttribute("aria-disabled", "true");
    }

    wait(RIGHT_DELAY_MS);
    expect(picture()).toHaveAccessibleName("plaža");
    expect(options().map((button) => button.textContent)).toEqual([
      "plaža",
      "more",
      "pijesak",
    ]);
    expect(screen.getByRole("status")).toHaveTextContent("Slika 2 od 6");
  });

  it("shows a dot per round: the done ones, then the current one", () => {
    renderGame();
    expect(dots()).toHaveLength(6);

    solveRound();
    solveRound();

    expect([...dots()].map((dot) => dot.getAttribute("data-done"))).toEqual([
      "true",
      "true",
      "false",
      "false",
      "false",
      "false",
    ]);
    expect(dots()[2]).toHaveAttribute("data-current", "true");
  });

  it("shows Bravo! after the last round, with the focus on it", () => {
    renderGame();

    for (let round = 0; round < TEXTS.length - 1; round += 1) {
      solveRound();
    }
    expect(bravo()).not.toBeInTheDocument();
    solveRound();

    expect(bravo()).toHaveTextContent("Bravo!");
    expect(bravo()).toHaveFocus();
    expect(screen.getByText("Sad znaš još 6 novih riječi.")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Nazad na mjesto" }),
    ).toHaveAttribute("href", PLACE_HREF);
  });

  it("praises the learner by name", () => {
    renderGame({ learnerName: "Mia" });

    playToBravo();

    expect(bravo()).toHaveTextContent("Bravo, Mia!");
  });

  it("calls onCompleted once, when the last round is solved, and not again on a second game", () => {
    const onCompleted = vi.fn();
    renderGame({ onCompleted });

    for (let round = 0; round < TEXTS.length - 1; round += 1) {
      solveRound();
    }
    expect(onCompleted).not.toHaveBeenCalled();
    solveRound();
    expect(onCompleted).toHaveBeenCalledTimes(1);

    wait(SETTLE_DELAY_MS);
    fireEvent.click(playAgain());
    playToBravo();

    expect(bravo()).toBeInTheDocument();
    expect(onCompleted).toHaveBeenCalledTimes(1);
  });

  it("deals a new game on Igraj ponovo, with the focus on its first word, and only praises at its end", () => {
    renderGame({
      reward: { placeId: "budva", name: "Budva", stars: 3 },
    });
    playToBravo();
    expect(screen.getByText("Nova naljepnica")).toBeVisible();

    fireEvent.click(playAgain());
    expect(bravo()).not.toBeInTheDocument();
    expect(option("more")).toHaveFocus();
    expect(dots()[0]).toHaveAttribute("data-current", "true");

    playToBravo();
    expect(screen.getByText("Sve riječi su pronađene!")).toBeVisible();
    expect(screen.queryByText("Nova naljepnica")).not.toBeInTheDocument();
  });

  it("ignores the Bravo! buttons for a moment, so a tap meant for a word presses neither", () => {
    renderGame();
    for (let round = 0; round < TEXTS.length; round += 1) {
      solveRound();
    }

    fireEvent.click(playAgain());
    expect(bravo()).toBeInTheDocument();

    wait(SETTLE_DELAY_MS);
    fireEvent.click(playAgain());
    expect(bravo()).not.toBeInTheDocument();
  });

  it("plays only as many rounds as its cap", () => {
    renderGame({ rounds: 3 });

    expect(dots()).toHaveLength(3);
    solveRound();
    solveRound();
    solveRound();
    wait(SETTLE_DELAY_MS);

    expect(screen.getByText("Sad znaš još 3 nove riječi.")).toBeVisible();
  });

  it("leads back where it is told, with its own label", () => {
    renderGame({ placeHref: "/play/words", backLabel: "Nazad na riječi" });

    playToBravo();

    expect(
      screen.getByRole("link", { name: "Nazad na riječi" }),
    ).toHaveAttribute("href", "/play/words");
  });

  it("only praises a game that teaches no new words, such as practice", () => {
    renderGame({ teachesWords: false });

    playToBravo();

    expect(screen.queryByText(/riječi\./)).not.toBeInTheDocument();
    expect(screen.getByText("Sve riječi su pronađene!")).toBeVisible();
  });

  it("leads to the map with a yellow Otvorio se put! when the game finished the place (#371)", () => {
    renderGame({ roadOpenHref: "/play" });

    playToBravo();

    const road = screen.getByRole("link", { name: "Otvorio se put!" });
    expect(road).toHaveAttribute("href", "/play");
    expect(road).toHaveClass("bg-kid-yellow");
    expect(
      screen.getByRole("link", { name: "Nazad na mjesto" }),
    ).toHaveAttribute("href", PLACE_HREF);
  });

  it("offers Otvorio se put! on the first Bravo! only: a second game is a replay", () => {
    renderGame({ roadOpenHref: "/play" });
    playToBravo();
    fireEvent.click(playAgain());

    playToBravo();

    expect(
      screen.queryByRole("link", { name: "Otvorio se put!" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nazad na mjesto" })).toHaveClass(
      "bg-kid-yellow",
    );
  });

  it("offers no Otvorio se put! when the game did not finish the place", () => {
    renderGame();

    playToBravo();

    expect(
      screen.queryByRole("link", { name: "Otvorio se put!" }),
    ).not.toBeInTheDocument();
  });

  it("shows nothing for words that deal no game", () => {
    const { container } = renderGame({ words: makeWords().slice(0, 2) });

    expect(container).toBeEmptyDOMElement();
  });
});

// The right word's recording (#407): see stubAudio.
describe("MatchGame, in English (ADR 0011)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("asks and answers in English, the words in Montenegrin", () => {
    render(
      <MatchGame
        words={makeWords()}
        placeHref={PLACE_HREF}
        random={NO_SHUFFLE}
      />,
      { locale: "en" },
    );
    const board = screen.getByRole("group", {
      name: "Match the word to the picture",
    });

    expect(board).not.toHaveAttribute("lang");
    expect(
      within(board).getByText("Which word goes with the picture?"),
    ).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Picture 1 of 6");
    expect(within(board).getByRole("img")).toHaveAttribute(
      "lang",
      "sr-Latn-ME",
    );
    const wrong = within(board).getByRole("button", { name: "plaža" });
    expect(wrong).toHaveAttribute("lang", "sr-Latn-ME");

    fireEvent.click(wrong);
    expect(screen.getByRole("status")).toHaveTextContent("Try again.");

    fireEvent.click(within(board).getByRole("button", { name: "more" }));
    expect(screen.getByRole("status")).toHaveTextContent("Correct!");
  });
});

describe("MatchGame sound", () => {
  let audio: AudioStub;

  beforeEach(() => {
    vi.useFakeTimers();
    audio = stubAudio();
  });

  afterEach(() => {
    // Unmounted while pause() is still stubbed: unmounting stops the sound.
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
    setSoundOn(true);
  });

  function wordsWithSound(): MatchWord[] {
    return makeWords().map((word, index) => ({
      ...word,
      audioUrl: `/media/words/000${index + 1}.mp3`,
    }));
  }

  const MORE = "/media/words/0001.mp3";

  it("plays the right word's recording, and nothing for a wrong one", () => {
    renderGame({ words: wordsWithSound() });

    fireEvent.click(option("plaža"));
    expect(audio.played).toEqual([]);

    fireEvent.click(option("more"));
    expect(audio.played).toEqual([MORE]);
  });

  it("waits for the recording to end before the next picture", () => {
    renderGame({ words: wordsWithSound() });
    fireEvent.click(option("more"));

    wait(RIGHT_DELAY_MS);
    expect(picture()).toHaveAccessibleName("More");

    audio.ended();
    expect(picture()).toHaveAccessibleName("plaža");
  });

  it("still shows the right word a moment when its recording is shorter", () => {
    renderGame({ words: wordsWithSound() });
    fireEvent.click(option("more"));

    audio.ended();
    expect(picture()).toHaveAccessibleName("More");

    wait(RIGHT_DELAY_MS);
    expect(picture()).toHaveAccessibleName("plaža");
  });

  it("goes on without a recording that does not end", () => {
    renderGame({ words: wordsWithSound() });
    fireEvent.click(option("more"));

    wait(SOUND_LIMIT_MS - 1);
    expect(picture()).toHaveAccessibleName("More");
    wait(1);
    expect(picture()).toHaveAccessibleName("plaža");
  });

  it("plays nothing, and does not wait, with the sound off", () => {
    setSoundOn(false);
    renderGame({ words: wordsWithSound() });

    fireEvent.click(option("more"));
    wait(RIGHT_DELAY_MS);

    expect(audio.played).toEqual([]);
    expect(picture()).toHaveAccessibleName("plaža");
  });

  it("does not wait for a word without a recording", () => {
    renderGame();

    fireEvent.click(option("more"));
    wait(RIGHT_DELAY_MS);

    expect(audio.played).toEqual([]);
    expect(picture()).toHaveAccessibleName("plaža");
  });

  it("stops the recording when the game leaves the screen", () => {
    const { unmount } = renderGame({ words: wordsWithSound() });
    fireEvent.click(option("more"));
    audio.pause.mockClear();

    unmount();

    expect(audio.pause).toHaveBeenCalled();
  });
});

// Real timers: user-event and axe wait on them.
// A full page load renders the game on the server and hydrates it in the
// browser, so the game must be dealt in the browser only: two deals would not
// hydrate, and React would throw the server's away.
describe("MatchGame after a full page load", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("shows a picture with its own word on offer, and hydrates without errors", () => {
    const page = hydrate(
      <MatchGame
        words={makeWords()}
        placeHref={PLACE_HREF}
        random={drawingRandom()}
      />,
    );

    const round = within(page.container).getByRole("group", {
      name: "Spoji riječ i sliku",
    });
    const word = makeWords().find(
      ({ text }) => text === within(round).getByRole("img").ariaLabel,
    );
    expect(word).toBeDefined();
    expect(round.querySelector("img")).toHaveAttribute("src", word?.imageUrl);
    expect(
      within(round).getByRole("button", {
        name: word?.text.toLocaleLowerCase(CONTENT_LANG),
      }),
    ).toBeInTheDocument();
    expect(page.onRecoverableError).not.toHaveBeenCalled();
    page.cleanUp();
  });
});

describe("MatchGame with the keyboard and axe", () => {
  it("plays with the keyboard, and keeps the focus on the words between rounds", async () => {
    const user = userEvent.setup();
    renderGame();

    await user.tab();
    expect(option("more")).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(
      await screen.findByRole("img", { name: "plaža" }, { timeout: 2000 }),
    ).toBeInTheDocument();
    expect(option("plaža")).toHaveFocus();
  });

  it("has no axe violations with a word set aside", async () => {
    const { container } = renderGame();
    fireEvent.click(option("plaža"));

    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations with the right word showing", async () => {
    const { container } = renderGame();
    fireEvent.click(option("more"));

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("MatchGame while its pictures load", () => {
  let decode: ReturnType<typeof stubImageDecode>;

  beforeEach(() => {
    decode = stubImageDecode();
  });

  afterEach(() => {
    decode.restore();
    vi.useRealTimers();
  });

  function round() {
    return screen.queryByRole("group", { name: "Spoji riječ i sliku" });
  }

  it("shows the round's shape, not the first round, until every round's picture is decoded", async () => {
    renderGame();

    expect(round()).not.toBeInTheDocument();
    expect(screen.getByTestId("match-skeleton")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Učitavam…");
    expect(decode.requests.map(({ src }) => src)).toEqual(
      makeWords().map(({ imageUrl }) => imageUrl),
    );

    await act(() => decode.loadAll());

    expect(round()).toBeInTheDocument();
    expect(screen.queryByTestId("match-skeleton")).not.toBeInTheDocument();
  });

  it("decodes each picture as the round's picture will choose it", async () => {
    renderGame();
    await act(() => decode.loadAll());

    const image = picture().querySelector("img");
    expect(image).toHaveAttribute(
      "srcset",
      "/media/words/0001-512.webp 512w, /media/words/0001.webp 1024w",
    );
    expect(decode.requests[0]?.srcset).toBe(image?.getAttribute("srcset"));
    expect(decode.requests[0]?.sizes).toBe(image?.getAttribute("sizes"));
  });

  it("starts anyway when a picture fails", async () => {
    renderGame();

    await act(() => decode.failFirst());

    expect(round()).toBeInTheDocument();
  });

  it("leaves the focus alone when the first round appears", async () => {
    renderGame();

    await act(() => decode.loadAll());

    expect(document.body).toHaveFocus();
  });

  it("gives the first word the focus after Igraj ponovo, once the round appears", async () => {
    vi.useFakeTimers();
    renderGame();
    await act(() => decode.loadAll());
    playToBravo();

    fireEvent.click(playAgain());
    await act(() => decode.loadAll());

    expect(options()[0]).toHaveFocus();
  });
});

describe("MatchGame in the counting chapter (#374)", () => {
  // "Brojimo" in Berane: words 281 (jedan) to 286 (šest), with pictures.
  const COUNTING = ["jedan", "dva", "tri", "četiri", "pet", "šest"];

  function countingWords(): MatchWord[] {
    return COUNTING.map((text, index) => {
      const number = 281 + index;
      return {
        id: `word-${number}`,
        number,
        text,
        imageUrl: `/media/words/0${number}.webp`,
        imageUrl512: `/media/words/0${number}-512.webp`,
      };
    });
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the round's numeral, not a picture, named by its word", () => {
    vi.useFakeTimers();
    renderGame({ words: countingWords() });

    expect(picture()).toHaveAccessibleName("jedan");
    expect(picture()).toHaveTextContent("1");
    expect(picture().querySelector("img")).toBeNull();

    fireEvent.click(option("jedan"));
    wait(RIGHT_DELAY_MS);

    expect(picture()).toHaveAccessibleName("dva");
    expect(picture()).toHaveTextContent("2");
    expect(picture().querySelector("img")).toBeNull();
  });

  it("waits for no picture: the first round is there at once", async () => {
    const decode = stubImageDecode();
    try {
      renderGame({ words: countingWords() });
      await act(() => Promise.resolve());

      expect(decode.requests).toHaveLength(0);
      expect(picture()).toHaveTextContent("1");
    } finally {
      decode.restore();
    }
  });

  it("keeps the pictures of every other chapter", () => {
    renderGame();

    expect(picture().querySelector("img")).not.toBeNull();
    expect(picture()).not.toHaveTextContent(/\d/);
  });
});
