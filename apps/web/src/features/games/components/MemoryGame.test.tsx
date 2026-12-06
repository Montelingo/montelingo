import {
  act,
  cleanup,
  fireEvent,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createTranslator } from "next-intl";
import type { ReactElement } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { stubImageDecode } from "@/components/ui/test-image-decode";
import { PICTURES_READY_TIMEOUT_MS } from "@/components/ui/use-word-pictures-ready";

import { MESSAGES } from "@/i18n/messages";
import { IntlTestProvider, renderWithIntl as render } from "@/i18n/testing";
import { type Locale, languageTag } from "@/lib/locale";
import { setSoundOn } from "@/lib/sound-setting";
import { type AudioStub, stubAudio } from "@/lib/test-audio";

import { SOUND_LIMIT_MS } from "../hooks/use-right-word-sound";
import type { MemoryWord } from "../model/memory";
import {
  BRAVO_DELAY_MS,
  MemoryGame,
  type MemoryGameProps,
  MISS_DELAY_MS,
  SETTLE_DELAY_MS,
} from "./MemoryGame";

// "Na plaži" (Budva, words 1–6): six pictures, so a full board of 12 cards.
const TEXTS = ["more", "plaža", "pijesak", "sunce", "talas", "obala"];

function makeWords(): MemoryWord[] {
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
// every item where it is. The deal is then the words in order, two cards
// each: cards 1 and 2 are "more", 3 and 4 "plaža", and so on.
const NO_SHUFFLE = () => 0.999;

const PLACE_HREF = "/play/coast/kotor";
const MATCH_HREF = "/play/coast/kotor/kotor-old-town/match";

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

function renderGame(props: Partial<MemoryGameProps> = {}) {
  return render(
    <MemoryGame
      words={makeWords()}
      placeHref={PLACE_HREF}
      random={NO_SHUFFLE}
      {...props}
    />,
  );
}

/** Finds every pair of an unshuffled board: cards 1 and 2, 3 and 4, … */
function findAllPairs() {
  for (let position = 1; position <= TEXTS.length * 2; position += 2) {
    tap(position);
    tap(position + 1);
  }
}

/** Every pair found, the last one shown, and "Bravo!" settled. */
function playToBravo() {
  findAllPairs();
  wait(BRAVO_DELAY_MS);
  wait(SETTLE_DELAY_MS);
}

function bravo() {
  return screen.queryByRole("heading", { name: /^Bravo/ });
}

function playAgain() {
  return screen.getByRole("button", { name: "Igraj ponovo" });
}

/** Tap a card. A plain click: the miss's timer is faked, so a tap must not wait. */
function tap(position: number) {
  fireEvent.click(card(position));
}

function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** The row of markers above the board, one per pair. */
function markers(): Element[] {
  return Array.from(screen.getByTestId("memory-pairs").children);
}

function foundMarkers(): number {
  return markers().filter(
    (marker) => marker.getAttribute("data-found") === "true",
  ).length;
}

/**
 * A found card's name: its word, then ", par pronađen". The word is in its own
 * span, marked Montenegrin; jsdom has no layout, so it puts a space after that
 * span, where a browser puts none.
 */
function pairFound(word: string, after = ", par pronađen"): RegExp {
  return new RegExp(`^${word} ?${after}$`);
}

/** A card by its place on the board, counted from 1 as a child would. */
function card(position: number) {
  const cards = screen.getAllByRole("button");
  const found = cards[position - 1];
  if (found === undefined) {
    throw new Error(`no card ${position}`);
  }
  return found;
}

describe("MemoryGame", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps a found pair turned over", () => {
    renderGame();

    tap(1);
    tap(2);
    wait(MISS_DELAY_MS * 5);

    expect(card(1)).toHaveAccessibleName(pairFound("more"));
    expect(card(2)).toHaveAccessibleName(pairFound("more"));
  });

  describe("the pairs found (#340)", () => {
    it("shows a marker per pair above the board, none filled, hidden from screen readers", () => {
      renderGame();

      expect(screen.getByTestId("memory-pairs")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      expect(markers()).toHaveLength(6);
      expect(foundMarkers()).toBe(0);
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
    });

    it("fills a marker at each pair found, and says how many", () => {
      renderGame();

      tap(1);
      tap(2);
      expect(foundMarkers()).toBe(1);
      expect(screen.getByRole("status")).toHaveTextContent("1 od 6 parova");

      tap(3);
      tap(4);
      expect(foundMarkers()).toBe(2);
      expect(screen.getByRole("status")).toHaveTextContent("2 od 6 parova");
    });

    it("fills nothing and says nothing new on a miss", () => {
      renderGame();
      tap(1);
      tap(2);

      tap(3);
      tap(5);
      wait(MISS_DELAY_MS);

      expect(foundMarkers()).toBe(1);
      expect(screen.getByRole("status")).toHaveTextContent("1 od 6 parova");
    });

    it("counts a smaller board's pairs in their own form", () => {
      renderGame({ words: makeWords().slice(0, 3) });

      expect(markers()).toHaveLength(3);
      tap(1);
      tap(2);

      expect(screen.getByRole("status")).toHaveTextContent("1 od 3 para");
    });

    // jsdom applies no CSS, so this reads the class names that do the work.
    it("pops both cards of a found pair, only where motion is allowed", () => {
      renderGame();

      tap(1);
      tap(2);

      expect(card(1)).toHaveClass("motion-safe:animate-pop");
      expect(card(2)).toHaveClass("motion-safe:animate-pop");
      expect(card(3)).not.toHaveClass("motion-safe:animate-pop");
    });
  });

  it("shows a miss for about a second, then turns it back", () => {
    renderGame();

    tap(2);
    tap(3);
    expect(card(2)).toHaveAccessibleName("more");
    expect(card(3)).toHaveAccessibleName("plaža");

    wait(MISS_DELAY_MS - 200);
    expect(card(3)).toHaveAccessibleName("plaža");

    wait(200);
    expect(card(2)).toHaveAccessibleName("karta 2, licem dolje");
    expect(card(3)).toHaveAccessibleName("karta 3, licem dolje");
  });

  it("writes a found pair's word under its pictures, and no other", () => {
    renderGame();

    // The word on the card, not in its name for screen readers.
    const shown = { ignore: ".sr-only, .sr-only *, script, style" };
    tap(1);
    expect(within(card(1)).queryByText("more", shown)).not.toBeInTheDocument();

    tap(2);
    expect(within(card(1)).getByText("more", shown)).toBeVisible();
    expect(within(card(2)).getByText("more", shown)).toBeVisible();
    expect(screen.queryByText("plaža")).not.toBeInTheDocument();
  });

  // jsdom applies no CSS, so these two read the class names that do the work.
  it("lays the board out 3 × 4 in portrait and 4 × 3 in landscape", () => {
    renderGame();

    expect(screen.getByRole("group", { name: "Memorija" })).toHaveClass(
      "grid-cols-3",
      "grid-rows-4",
      "landscape:grid-cols-4",
      "landscape:grid-rows-3",
    );
  });

  it("turns a card with an animation only when motion is allowed", () => {
    renderGame();

    const turning = card(1).firstElementChild;
    expect(turning).toHaveClass("motion-safe:transition-transform");
    expect(turning).not.toHaveClass("transition-transform");

    tap(1);
    expect(turning).toHaveClass("[transform:rotateY(180deg)]");
  });

  it("takes no taps while a miss is showing", () => {
    renderGame();

    tap(2);
    tap(3);
    tap(5);
    tap(6);

    expect(card(5)).toHaveAccessibleName("karta 5, licem dolje");
    expect(card(6)).toHaveAccessibleName("karta 6, licem dolje");
    for (const button of screen.getAllByRole("button")) {
      expect(button).toHaveAttribute("aria-disabled", "true");
    }

    wait(MISS_DELAY_MS);
    expect(card(5)).toHaveAttribute("aria-disabled", "false");
    tap(5);
    expect(card(5)).toHaveAccessibleName("pijesak");
  });

  it("shows the last pair a moment, then Bravo! with the focus on it", () => {
    renderGame();

    findAllPairs();
    expect(bravo()).not.toBeInTheDocument();
    expect(card(12)).toHaveAccessibleName(pairFound("obala"));

    wait(BRAVO_DELAY_MS);
    expect(bravo()).toHaveTextContent("Bravo!");
    expect(bravo()).toHaveFocus();
    expect(screen.getByText("Sad znaš još 6 novih riječi.")).toBeVisible();
    // In the interface language: it inherits <html lang> (ADR 0011).
    expect(bravo()?.closest("[lang]")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Nazad na mjesto" }),
    ).toHaveAttribute("href", PLACE_HREF);
    expect(playAgain()).toBeVisible();
  });

  it("praises the learner by name", () => {
    renderGame({ learnerName: "Mia" });

    playToBravo();

    expect(bravo()).toHaveTextContent("Bravo, Mia!");
  });

  it("calls onCompleted once, when the last pair is found, and not again on a second game", () => {
    const onCompleted = vi.fn();
    renderGame({ onCompleted });

    findAllPairs();
    expect(onCompleted).toHaveBeenCalledTimes(1);

    wait(BRAVO_DELAY_MS);
    wait(SETTLE_DELAY_MS);
    fireEvent.click(playAgain());
    playToBravo();

    expect(bravo()).toBeInTheDocument();
    expect(onCompleted).toHaveBeenCalledTimes(1);
  });

  it("deals a new shuffle on Igraj ponovo, with the focus on the first card", () => {
    const random = vi.fn(NO_SHUFFLE);
    renderGame({ random });
    playToBravo();

    // Just above 0 moves the last item to the front, every swap: the words
    // come out plaža … obala, more, and the cards one step further on, so
    // card 1 is plaža's second card.
    random.mockImplementation(() => 0);
    fireEvent.click(playAgain());

    expect(bravo()).not.toBeInTheDocument();
    expect(card(1)).toHaveFocus();
    for (const button of screen.getAllByRole("button")) {
      expect(button).toHaveAccessibleName(/licem dolje$/);
    }
    tap(1);
    expect(card(1)).toHaveAccessibleName("plaža");
  });

  it("ignores the Bravo! buttons for a moment, so a tap meant for a card presses neither", () => {
    renderGame();
    findAllPairs();
    wait(BRAVO_DELAY_MS);

    fireEvent.click(playAgain());
    expect(bravo()).toBeInTheDocument();

    wait(SETTLE_DELAY_MS);
    fireEvent.click(playAgain());
    expect(bravo()).not.toBeInTheDocument();
  });

  it("shows the place's sticker when the game completes the place", () => {
    renderGame({
      reward: { placeId: "kotor", name: "Kotorske zidine", stars: 3 },
    });

    playToBravo();

    expect(screen.getByText("Nova naljepnica")).toBeVisible();
    expect(screen.getByText("Kotorske zidine")).toBeVisible();
    expect(screen.getByText("+3 zvjezdice")).toBeVisible();
  });

  it("gives the sticker and the new words once: a second game only praises", () => {
    renderGame({
      reward: { placeId: "kotor", name: "Kotorske zidine", stars: 3 },
    });
    playToBravo();
    fireEvent.click(playAgain());

    playToBravo();

    expect(bravo()).toBeInTheDocument();
    expect(screen.queryByText("Nova naljepnica")).not.toBeInTheDocument();
    expect(screen.queryByText(/novih riječi/)).not.toBeInTheDocument();
    expect(screen.getByText("Svi parovi su pronađeni!")).toBeVisible();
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

    expect(screen.queryByText(/novih riječi/)).not.toBeInTheDocument();
    expect(screen.getByText("Svi parovi su pronađeni!")).toBeVisible();
  });

  it("shows no sticker otherwise", () => {
    renderGame();

    playToBravo();

    expect(screen.queryByText("Nova naljepnica")).not.toBeInTheDocument();
  });

  it("leads on to Match with a yellow Spoji riječi, the way back below in white (#372)", () => {
    renderGame({ nextHref: MATCH_HREF });

    playToBravo();

    const next = screen.getByRole("link", { name: "Spoji riječi" });
    expect(next).toHaveAttribute("href", MATCH_HREF);
    expect(next).toHaveClass("bg-kid-yellow");
    const back = screen.getByRole("link", { name: "Nazad na mjesto" });
    expect(back).toHaveAttribute("href", PLACE_HREF);
    expect(back).toHaveClass("bg-white");
    expect(playAgain()).toHaveClass("bg-white");
    // Spoji riječi first, then Igraj ponovo, then the way back.
    expect(
      Array.from(document.querySelectorAll("a, button"), (element) =>
        element.textContent?.trim(),
      ),
    ).toEqual(["Spoji riječi", "Igraj ponovo", "Nazad na mjesto"]);
  });

  it("still leads on to Match after Igraj ponovo", () => {
    renderGame({ nextHref: MATCH_HREF });
    playToBravo();
    fireEvent.click(playAgain());

    playToBravo();

    expect(screen.getByRole("link", { name: "Spoji riječi" })).toHaveAttribute(
      "href",
      MATCH_HREF,
    );
  });

  it("leads to the map with Otvorio se put!, not to Match, when the game finished the place (#371)", () => {
    renderGame({ nextHref: MATCH_HREF, roadOpenHref: "/play" });

    playToBravo();

    const road = screen.getByRole("link", { name: "Otvorio se put!" });
    expect(road).toHaveAttribute("href", "/play");
    expect(road).toHaveClass("bg-kid-yellow");
    expect(
      screen.queryByRole("link", { name: "Spoji riječi" }),
    ).not.toBeInTheDocument();
  });

  it("offers Otvorio se put! on the first Bravo! only, then Match again", () => {
    renderGame({ nextHref: MATCH_HREF, roadOpenHref: "/play" });
    playToBravo();
    fireEvent.click(playAgain());

    playToBravo();

    expect(
      screen.queryByRole("link", { name: "Otvorio se put!" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Spoji riječi" })).toHaveAttribute(
      "href",
      MATCH_HREF,
    );
  });

  it("keeps the way back yellow, and offers no Spoji riječi, without Match", () => {
    renderGame();

    playToBravo();

    expect(
      screen.queryByRole("link", { name: "Spoji riječi" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nazad na mjesto" })).toHaveClass(
      "bg-kid-yellow",
    );
  });
});

// A found pair's recording (#407): see stubAudio.
describe("MemoryGame sound", () => {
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

  function wordsWithSound(): MemoryWord[] {
    return makeWords().map((word, index) => ({
      ...word,
      audioUrl: `/media/words/000${index + 1}.mp3`,
    }));
  }

  const MORE = "/media/words/0001.mp3";
  const PLAZA = "/media/words/0002.mp3";

  it("plays a found pair's recording, and nothing for one card or a miss", () => {
    renderGame({ words: wordsWithSound() });

    tap(1);
    tap(3);
    wait(MISS_DELAY_MS);
    expect(audio.played).toEqual([]);

    tap(1);
    tap(2);
    expect(audio.played).toEqual([MORE]);
  });

  it("lets the child go on turning cards while a word is said", () => {
    renderGame({ words: wordsWithSound() });
    tap(1);
    tap(2);

    tap(3);
    tap(4);

    expect(audio.played).toEqual([MORE, PLAZA]);
    expect(foundMarkers()).toBe(2);
  });

  it("waits for the last pair's recording before Bravo!", () => {
    renderGame({ words: wordsWithSound() });
    findAllPairs();

    wait(BRAVO_DELAY_MS);
    expect(bravo()).not.toBeInTheDocument();

    audio.ended();
    expect(bravo()).toHaveTextContent("Bravo!");
  });

  it("goes on to Bravo! without a last recording that does not end", () => {
    renderGame({ words: wordsWithSound() });
    findAllPairs();

    wait(SOUND_LIMIT_MS - 1);
    expect(bravo()).not.toBeInTheDocument();
    wait(1);
    expect(bravo()).toHaveTextContent("Bravo!");
  });

  it("plays nothing, and does not wait, with the sound off", () => {
    setSoundOn(false);
    renderGame({ words: wordsWithSound() });

    findAllPairs();
    wait(BRAVO_DELAY_MS);

    expect(audio.played).toEqual([]);
    expect(bravo()).toHaveTextContent("Bravo!");
  });
});

// Real timers: user-event and axe wait on them.
// A full page load renders the game on the server and hydrates it in the
// browser. React keeps the server's pictures where the deals differ, so the
// game must be dealt in the browser only.
describe("MemoryGame after a full page load", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("shows each turned card's own picture, and hydrates without errors", () => {
    const random = drawingRandom();
    const page = hydrate(
      <MemoryGame words={makeWords()} placeHref={PLACE_HREF} random={random} />,
    );
    const pictureOf = new Map(
      makeWords().map(({ text, imageUrl }) => [text, imageUrl]),
    );

    const cards = within(page.container).getAllByRole("button");
    expect(cards).toHaveLength(TEXTS.length * 2);
    for (let index = 0; index < cards.length; index += 2) {
      const turn = cards.slice(index, index + 2);
      for (const turned of turn) {
        fireEvent.click(turned);
      }
      for (const turned of turn) {
        // The word its name for screen readers says, marked Montenegrin.
        const word = turned.querySelector(".sr-only [lang]")?.textContent;
        const picture = pictureOf.get(word ?? "");
        expect(picture).toBeDefined();
        expect(turned.querySelector("img")).toHaveAttribute("src", picture);
      }
      wait(MISS_DELAY_MS);
    }
    expect(page.onRecoverableError).not.toHaveBeenCalled();
    page.cleanUp();
  });
});

describe("MemoryGame with the keyboard and axe", () => {
  it("plays with the keyboard: Tab to a card, Enter or Space turns it", async () => {
    const user = userEvent.setup();
    renderGame();

    await user.tab();
    expect(card(1)).toHaveFocus();
    await user.keyboard("{Enter}");
    await user.tab();
    await user.keyboard(" ");

    expect(card(1)).toHaveAccessibleName(pairFound("more"));
    expect(card(2)).toHaveAccessibleName(pairFound("more"));
  });

  it("has no axe violations on the board", async () => {
    const { container } = renderGame();
    tap(1);

    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations on Bravo! with a sticker", async () => {
    const { container } = renderGame({
      learnerName: "Mia",
      reward: { placeId: "kotor", name: "Kotorske zidine", stars: 3 },
    });
    findAllPairs();
    await screen.findByRole(
      "heading",
      { name: "Bravo, Mia!" },
      { timeout: 3000 },
    );

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("MemoryGame while its pictures load", () => {
  let decode: ReturnType<typeof stubImageDecode>;

  beforeEach(() => {
    decode = stubImageDecode();
  });

  afterEach(() => {
    decode.restore();
    vi.useRealTimers();
  });

  function board() {
    return screen.queryByRole("group", { name: "Memorija" });
  }

  it("shows a block for each card, not the board, until every picture is decoded", async () => {
    renderGame();

    expect(board()).not.toBeInTheDocument();
    expect(screen.getAllByTestId("memory-card-skeleton")).toHaveLength(
      TEXTS.length * 2,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Učitavam…");

    await act(() => decode.loadAll());

    expect(board()).toBeInTheDocument();
    expect(
      screen.queryByTestId("memory-card-skeleton"),
    ).not.toBeInTheDocument();
  });

  it("decodes each picture once, choosing the 512 px file as the cards do", () => {
    renderGame();

    expect(decode.requests).toHaveLength(TEXTS.length);
    for (const [index, request] of decode.requests.entries()) {
      const number = String(index + 1).padStart(4, "0");
      expect(request.srcset).toBe(
        `/media/words/${number}-512.webp 512w, /media/words/${number}.webp 1024w`,
      );
      expect(request.sizes).toBe(
        "(orientation: landscape) min(25vw, 18rem), 33vw",
      );
    }
  });

  it("gives the cards the same choice of files", async () => {
    renderGame();
    await act(() => decode.loadAll());

    fireEvent.click(card(1));

    const image = card(1).querySelector("img");
    expect(image).toHaveAttribute(
      "srcset",
      "/media/words/0001-512.webp 512w, /media/words/0001.webp 1024w",
    );
    expect(image).toHaveAttribute("sizes", decode.requests[0]?.sizes);
  });

  it("starts anyway when a picture fails, which shows the placeholder", async () => {
    renderGame();

    await act(() => decode.failFirst());

    expect(board()).toBeInTheDocument();
  });

  it("starts anyway when a picture never arrives", () => {
    vi.useFakeTimers();
    renderGame();

    wait(PICTURES_READY_TIMEOUT_MS - 1);
    expect(board()).not.toBeInTheDocument();

    wait(1);
    expect(board()).toBeInTheDocument();
  });

  it("gives the first card the focus after Igraj ponovo, once the cards appear", async () => {
    vi.useFakeTimers();
    renderGame();
    await act(() => decode.loadAll());
    playToBravo();

    fireEvent.click(playAgain());
    expect(board()).not.toBeInTheDocument();
    await act(() => decode.loadAll());

    expect(card(1)).toHaveFocus();
  });
});

// The pairs count's catalog plurals (ICU), as the status line says them.
function memoryT(locale: Locale) {
  return createTranslator({
    locale: languageTag(locale),
    messages: MESSAGES[locale],
    namespace: "games.memory",
  });
}

describe("the pairs found, in the catalogs", () => {
  it("counts the pairs in Montenegrin's forms, after od", () => {
    const t = memoryT("me");
    expect(t("pairsFound", { found: 1, total: 3 })).toBe("1 od 3 para");
    expect(t("pairsFound", { found: 2, total: 4 })).toBe("2 od 4 para");
    expect(t("pairsFound", { found: 1, total: 5 })).toBe("1 od 5 parova");
    expect(t("pairsFound", { found: 6, total: 6 })).toBe("6 od 6 parova");
  });

  it("counts them in English", () => {
    const t = memoryT("en");
    expect(t("pairsFound", { found: 2, total: 6 })).toBe("2 of 6 pairs");
  });
});

describe("MemoryGame, in English (ADR 0011)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("names the board and the cards in English, the words in Montenegrin", () => {
    render(
      <MemoryGame
        words={makeWords()}
        placeHref={PLACE_HREF}
        random={NO_SHUFFLE}
      />,
      { locale: "en" },
    );

    expect(screen.getByRole("group", { name: "Memory" })).not.toHaveAttribute(
      "lang",
    );
    expect(card(1)).toHaveAccessibleName("card 1, face down");

    tap(1);
    tap(2);

    expect(card(1)).toHaveAccessibleName(pairFound("more", ", pair found"));
    expect(screen.getByRole("status")).toHaveTextContent("1 of 6 pairs");
    // The word in the card's name is marked, as is the word under the pictures.
    for (const word of within(card(1)).getAllByText("more")) {
      expect(word).toHaveAttribute("lang", "sr-Latn-ME");
    }
  });
});

describe("MemoryGame in the counting chapter (#374)", () => {
  // "Brojimo" in Berane: words 281 (jedan) to 286 (šest), with pictures.
  const COUNTING = ["jedan", "dva", "tri", "četiri", "pet", "šest"];

  function countingWords(): MemoryWord[] {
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

  it("turns a card to its numeral, not a picture, still named by its word", () => {
    vi.useFakeTimers();
    renderGame({ words: countingWords() });

    tap(5);
    tap(6);

    expect(card(5)).toHaveAccessibleName(pairFound("tri"));
    expect(card(5)).toHaveTextContent("3");
    expect(card(6)).toHaveTextContent("3");
    expect(card(5).querySelector("img")).toBeNull();
  });

  it("shows no picture on any card", () => {
    renderGame({ words: countingWords() });

    for (const button of screen.getAllByRole("button")) {
      expect(button.querySelector("img")).toBeNull();
    }
  });

  it("waits for no picture: the board is there at once", async () => {
    const decode = stubImageDecode();
    try {
      renderGame({ words: countingWords() });
      await act(() => Promise.resolve());

      expect(decode.requests).toHaveLength(0);
      expect(
        screen.getByRole("group", { name: "Memorija" }),
      ).toBeInTheDocument();
    } finally {
      decode.restore();
    }
  });
});
