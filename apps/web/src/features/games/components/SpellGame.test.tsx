import {
  act,
  cleanup,
  fireEvent,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { setSoundOn } from "@/lib/sound-setting";
import { type AudioStub, stubAudio } from "@/lib/test-audio";
import { SETTLE_DELAY_MS } from "@/lib/use-settled";

import { IntlTestProvider, renderWithIntl as render } from "@/i18n/testing";

import { SOUND_LIMIT_MS } from "../hooks/use-right-word-sound";
import { spellLetters, type SpellWord } from "../model/spell";
import { SOLVED_DELAY_MS, SpellGame, type SpellGameProps } from "./SpellGame";

// Six learned words: a game plays five, and "galeb", the sixth, is left out.
const TEXTS = ["more", "rak", "Konj", "riba", "sunce", "galeb"];

function makeWords(): SpellWord[] {
  return TEXTS.map((text, index) => ({
    id: `word-${index + 1}`,
    text,
    imageUrl: `/media/words/${String(index + 1).padStart(4, "0")}.webp`,
    imageUrl512: `/media/words/${String(index + 1).padStart(4, "0")}-512.webp`,
  }));
}

// Fisher–Yates swaps item i with item ⌊random · (i + 1)⌋: just under 1 keeps
// every item where it is. The game then takes the first five words and plays
// them shortest first: rak, konj, more, riba, sunce. Tiles left in order are
// turned by one, so "rak"'s tiles are a, k, r.
const NO_SHUFFLE = () => 0.999;
const ORDER = ["rak", "Konj", "more", "riba", "sunce"];

const WORDS_HREF = "/play/words";
const BACK_LABEL = "Nazad na riječi";

function renderGame(props: Partial<SpellGameProps> = {}) {
  return render(
    <SpellGame
      words={makeWords()}
      placeHref={WORDS_HREF}
      backLabel={BACK_LABEL}
      random={NO_SHUFFLE}
      {...props}
    />,
  );
}

/** The board, named in either interface language. */
function game() {
  return screen.getByRole("group", {
    name: /^(Sastavi riječ za sliku|Spell the word for the picture)$/,
  });
}

function picture() {
  return within(game()).getByRole("img");
}

function tiles() {
  return within(game()).getAllByRole("button");
}

/** The first tile with `letter` that still takes a tap. */
function tile(letter: string) {
  const found = within(game())
    .getAllByRole("button", { name: letter })
    .find((button) => button.getAttribute("aria-disabled") === "false");
  if (found === undefined) {
    throw new Error(`no open tile ${letter}`);
  }
  return found;
}

function slots() {
  return Array.from(screen.getByTestId("spell-slots").children);
}

function steps() {
  return screen.getByTestId("spell-steps").children;
}

function status() {
  return screen.getByRole("status");
}

function bravo() {
  return screen.queryByRole("heading", { name: /^Bravo/ });
}

function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** Tap the word's letters in order, then wait for the next word. */
function spellWord(text: string) {
  for (const letter of spellLetters(text.toLowerCase())) {
    fireEvent.click(tile(letter));
  }
  wait(SOLVED_DELAY_MS);
}

/** Every word spelled, and "Bravo!" settled. */
function playToBravo() {
  for (const text of ORDER) {
    spellWord(text);
  }
  wait(SETTLE_DELAY_MS);
}

describe("SpellGame", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the shortest word's picture, an empty slot per letter, and its letters as tiles", () => {
    renderGame();

    expect(picture()).toHaveAccessibleName("rak");
    expect(picture().querySelector("img")).toHaveAttribute(
      "src",
      "/media/words/0002.webp",
    );
    expect(slots()).toHaveLength(3);
    expect(slots().map((slot) => slot.textContent)).toEqual(["", "", ""]);
    expect(tiles().map((button) => button.textContent)).toEqual([
      "a",
      "k",
      "r",
    ]);
    expect(picture()).toHaveAttribute("lang", "sr-Latn-ME");
    expect(tiles()[0]?.closest("[lang]")).toHaveAttribute("lang", "sr-Latn-ME");
    expect(status()).toHaveTextContent("Riječ 1 od 5");
  });

  it("fills the next slot with a right tile, and keeps the tile in place, faded", () => {
    renderGame();

    fireEvent.click(tile("r"));

    expect(slots().map((slot) => slot.textContent)).toEqual(["r", "", ""]);
    const placed = within(game()).getByRole("button", { name: "r" });
    expect(placed).toHaveAttribute("aria-disabled", "true");
    expect(placed).toHaveClass("opacity-30");
    expect(status()).toHaveTextContent("r");
  });

  it("shakes a wrong tile back, fills nothing, and lets it be tapped again", () => {
    renderGame();

    const k = tile("k");
    fireEvent.click(k);

    expect(slots().map((slot) => slot.textContent)).toEqual(["", "", ""]);
    expect(k).toHaveAttribute("aria-disabled", "false");
    expect(k).toHaveClass("border-kid-red");
    const letter = k.firstElementChild;
    expect(letter).toHaveClass("motion-safe:animate-wiggle");
    expect(status()).toHaveTextContent("Pokušaj ponovo.");

    // A second bounce plays the shake again, on the same button.
    fireEvent.click(k);
    expect(k.firstElementChild).not.toBe(letter);
    expect(tile("k")).toBe(k);

    // A right tile clears it.
    fireEvent.click(tile("r"));
    expect(k).not.toHaveClass("border-kid-red");
  });

  it("takes no tap on a placed tile", () => {
    renderGame();
    fireEvent.click(tile("r"));

    fireEvent.click(within(game()).getByRole("button", { name: "r" }));

    expect(slots().map((slot) => slot.textContent)).toEqual(["r", "", ""]);
    expect(status()).toHaveTextContent("r");
  });

  it("shows the spelled word a moment, then the next one", () => {
    renderGame();

    fireEvent.click(tile("r"));
    fireEvent.click(tile("a"));
    fireEvent.click(tile("k"));

    expect(status()).toHaveTextContent("Tačno! rak");
    expect(
      slots().every((slot) => slot.classList.contains("bg-kid-green")),
    ).toBe(true);
    expect(tiles().every((button) => button.ariaDisabled === "true")).toBe(
      true,
    );

    wait(SOLVED_DELAY_MS - 1);
    expect(picture()).toHaveAccessibleName("rak");
    wait(1);
    expect(picture()).toHaveAccessibleName("Konj");
  });

  it("gives lj, nj and dž one tile and one slot each", () => {
    renderGame();
    spellWord("rak");

    expect(slots()).toHaveLength(3);
    expect(
      tiles()
        .map((button) => button.textContent)
        .sort(),
    ).toEqual(["k", "nj", "o"]);
  });

  it("shows a step per word: the done ones, then the current one", () => {
    renderGame();
    expect(steps()).toHaveLength(5);

    spellWord("rak");
    spellWord("konj");

    expect(steps()[0]).toHaveAttribute("data-done", "true");
    expect(steps()[1]).toHaveAttribute("data-done", "true");
    expect(steps()[2]).toHaveAttribute("data-current", "true");
    expect(steps()[3]).toHaveAttribute("data-done", "false");
    expect(status()).toHaveTextContent("Riječ 3 od 5");
  });

  it("shows Bravo! after the fifth word, with the focus on it, and leads back to Riječi", () => {
    renderGame({ learnerName: "Mia" });

    for (const text of ORDER.slice(0, -1)) {
      spellWord(text);
    }
    expect(bravo()).not.toBeInTheDocument();
    spellWord("sunce");

    expect(bravo()).toHaveTextContent("Bravo, Mia!");
    expect(bravo()).toHaveFocus();
    expect(screen.getByText("Sve riječi su složene!")).toBeVisible();
    expect(screen.getByRole("link", { name: BACK_LABEL })).toHaveAttribute(
      "href",
      WORDS_HREF,
    );
  });

  it("calls onCompleted for every game played to the end, Igraj ponovo's too", () => {
    const onCompleted = vi.fn();
    renderGame({ onCompleted });

    playToBravo();
    expect(onCompleted).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Igraj ponovo" }));
    expect(bravo()).not.toBeInTheDocument();
    expect(picture()).toHaveAccessibleName("rak");
    expect(tiles()[0]).toHaveFocus();

    playToBravo();
    expect(onCompleted).toHaveBeenCalledTimes(2);
  });

  it("plays fewer words when fewer can be spelled", () => {
    const onCompleted = vi.fn();
    renderGame({ words: makeWords().slice(0, 2), onCompleted });

    expect(steps()).toHaveLength(2);
    spellWord("rak");
    spellWord("more");

    expect(onCompleted).toHaveBeenCalledTimes(1);
  });

  it("shows nothing for words that deal no game", () => {
    const { container } = renderGame({
      words: [
        {
          id: "w",
          text: "morski konjić",
          imageUrl: "/w.webp",
          imageUrl512: "/w-512.webp",
        },
      ],
    });

    expect(container).toBeEmptyDOMElement();
  });
});

// The spelled word's recording (#407): see stubAudio.
describe("SpellGame, in English (ADR 0011)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function renderInEnglish() {
    return render(
      <SpellGame
        words={makeWords()}
        placeHref={WORDS_HREF}
        backLabel="Back to the words"
        random={NO_SHUFFLE}
      />,
      { locale: "en" },
    );
  }

  it("names the board and says each step in English, the word in Montenegrin", () => {
    renderInEnglish();

    expect(
      screen.getByRole("group", { name: "Spell the word for the picture" }),
    ).not.toHaveAttribute("lang");
    expect(status()).toHaveTextContent("Word 1 of 5");

    fireEvent.click(tile("a"));
    expect(status()).toHaveTextContent("Try again.");

    fireEvent.click(tile("r"));
    expect(within(status()).getByText("r")).toHaveAttribute(
      "lang",
      "sr-Latn-ME",
    );

    fireEvent.click(tile("a"));
    fireEvent.click(tile("k"));
    expect(status()).toHaveTextContent("Correct! rak");
    expect(within(status()).getByText("rak")).toHaveAttribute(
      "lang",
      "sr-Latn-ME",
    );
  });

  it("praises the whole game in English", () => {
    renderInEnglish();

    playToBravo();

    expect(screen.getByText("You spelled every word!")).toBeVisible();
  });
});

describe("SpellGame sound", () => {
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

  function wordsWithSound(): SpellWord[] {
    return makeWords().map((word, index) => ({
      ...word,
      audioUrl: `/media/words/000${index + 1}.mp3`,
    }));
  }

  const RAK = "/media/words/0002.mp3";

  /** Tap the word's letters in order. */
  function spell(text: string) {
    for (const letter of spellLetters(text)) {
      fireEvent.click(tile(letter));
    }
  }

  it("plays the word's recording once it is spelled, and nothing for a letter", () => {
    renderGame({ words: wordsWithSound() });

    fireEvent.click(tile("a"));
    fireEvent.click(tile("r"));
    fireEvent.click(tile("a"));
    expect(audio.played).toEqual([]);

    fireEvent.click(tile("k"));
    expect(audio.played).toEqual([RAK]);
  });

  it("waits for the recording to end before the next word", () => {
    renderGame({ words: wordsWithSound() });
    spell("rak");

    wait(SOLVED_DELAY_MS);
    expect(picture()).toHaveAccessibleName("rak");

    audio.ended();
    expect(picture()).toHaveAccessibleName("Konj");
  });

  it("goes on without a recording that does not end", () => {
    renderGame({ words: wordsWithSound() });
    spell("rak");

    wait(SOUND_LIMIT_MS - 1);
    expect(picture()).toHaveAccessibleName("rak");
    wait(1);
    expect(picture()).toHaveAccessibleName("Konj");
  });

  it("plays nothing, and does not wait, with the sound off", () => {
    setSoundOn(false);
    renderGame({ words: wordsWithSound() });

    spell("rak");
    wait(SOLVED_DELAY_MS);

    expect(audio.played).toEqual([]);
    expect(picture()).toHaveAccessibleName("Konj");
  });

  it("does not wait for a word without a recording", () => {
    renderGame();

    spell("rak");
    wait(SOLVED_DELAY_MS);

    expect(audio.played).toEqual([]);
    expect(picture()).toHaveAccessibleName("Konj");
  });
});

// The deal is random, so the server renders no round: two deals would not
// hydrate.
describe("SpellGame on the server", () => {
  it("renders no round", () => {
    const html = renderToString(
      <IntlTestProvider>
        <SpellGame
          words={makeWords()}
          placeHref={WORDS_HREF}
          backLabel={BACK_LABEL}
        />
      </IntlTestProvider>,
    );

    expect(html).toBe("");
  });
});

// Real timers: user-event and axe wait on them.
describe("SpellGame with the keyboard and axe", () => {
  it("plays with the keyboard, and keeps the focus on the tiles between words", async () => {
    const user = userEvent.setup();
    renderGame();

    // a, k, r: r is third.
    await user.tab();
    await user.tab();
    await user.tab();
    expect(tile("r")).toHaveFocus();
    await user.keyboard("{Enter}");
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    await user.keyboard("{Enter}");
    await user.tab();
    await user.keyboard("{Enter}");

    expect(
      await screen.findByRole("img", { name: "Konj" }, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(tiles()[0]).toHaveFocus();
  });

  it("has no axe violations with a tile bounced", async () => {
    const { container } = renderGame();
    fireEvent.click(tile("k"));

    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations with the word spelled", async () => {
    const { container } = renderGame();
    fireEvent.click(tile("r"));
    fireEvent.click(tile("a"));
    fireEvent.click(tile("k"));

    expect(await axe(container)).toHaveNoViolations();
  });
});
