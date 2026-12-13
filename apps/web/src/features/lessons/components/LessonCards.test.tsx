import {
  act,
  cleanup,
  fireEvent,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import { renderWithIntl as render } from "@/i18n/testing";
import { type AudioStub, stubAudio } from "@/lib/test-audio";

import { CARD_MS, type LessonWord, SOUND_START_TICKS } from "../model/lesson";
import {
  LessonCards,
  type LessonCardsProps,
  SETTLE_DELAY_MS,
} from "./LessonCards";

// "Ljeto i odjeća" (words 61–70): real images for most, none for the last two,
// so the placeholder shows. "Šešir" checks that a word card lowercases.
const TEXTS = [
  "majica",
  "šorc",
  "haljina",
  "Šešir",
  "naočare",
  "sandale",
  "kupaći kostim",
  "peškir",
  "suknja",
  "marama",
];

function makeWords(): LessonWord[] {
  return TEXTS.map((text, index) => {
    const number = 61 + index;
    const file = `/media/words/${String(number).padStart(4, "0")}`;
    return {
      id: `word-${number}`,
      number,
      text,
      imageUrl: index < 8 ? `${file}.webp` : null,
      imageUrl512: index < 8 ? `${file}-512.webp` : null,
    };
  });
}

const PLACE_HREF = "/play/primorje/budva";
const MEMORY_HREF = "/play/primorje/budva/budva-beach/memory";

function renderLesson(props: Partial<LessonCardsProps> = {}) {
  const user = userEvent.setup();
  const onFinished = vi.fn();
  const view = render(
    <LessonCards
      words={makeWords()}
      placeHref={PLACE_HREF}
      onFinished={onFinished}
      {...props}
    />,
  );
  return { user, onFinished, ...view };
}

type User = ReturnType<typeof userEvent.setup>;

/** Lets the screen on display settle, so its buttons take presses. */
function settle() {
  vi.setSystemTime(Date.now() + SETTLE_DELAY_MS);
}

// The lesson's cards, from 1: an odd card is word n's picture, the even card
// after it the word itself. Ten words make twenty cards, a second each.
const LAST_CARD = 20;

/** Lets `cards` seconds of the lesson play. */
function play(cards: number) {
  act(() => {
    vi.advanceTimersByTime(CARD_MS * cards);
  });
}

/** Starts the lesson and lets it play until `card` is on screen. */
async function goToCard(user: User, card: number) {
  await user.click(playButton("Počni"));
  play(card - 1);
}

/** Starts the lesson and lets it play past the last card, to "Bravo!". */
async function finishLesson(user: User) {
  await goToCard(user, LAST_CARD + 1);
  settle();
}

function playButton(name: "Počni" | "Pauza" | "Nastavi") {
  return screen.getByRole("button", { name });
}

function watchAgainButton() {
  return screen.getByRole("button", { name: "Pogledaj ponovo" });
}

function picture(name: string) {
  return screen.getByRole("img", { name });
}

/**
 * The word card's text: `text`, written on the card (a <p>; the status line
 * says the word too, in its own span).
 */
function wordCard(text: string) {
  return screen.getByText(text, { selector: "p" });
}

/** Checks the word card shows `text` alone: no picture beside it. */
function expectWordAlone(text: string) {
  expect(wordCard(text)).toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
}

function status() {
  return screen.getByRole("status");
}

/**
 * The pictures the page has asked the browser to fetch ahead. A preload has
 * nothing a user perceives, so this one helper reads the document's head:
 * React puts a responsive picture's files in the link's `imagesrcset`.
 */
function preloaded(): string {
  return Array.from(
    document.head.querySelectorAll<HTMLLinkElement>('link[rel="preload"]'),
  )
    .map((link) => link.getAttribute("imagesrcset") ?? "")
    .join(" ");
}

function dots(): Element[] {
  return Array.from(screen.getByTestId("lesson-dots").children);
}

/** The current dot, from 1. */
function currentDot(): number {
  return (
    dots().findIndex((dot) => dot.getAttribute("data-current") === "true") + 1
  );
}

function bravo() {
  return screen.queryByRole("heading", { name: "Bravo!" });
}

/** The page goes to the background (another app, a locked tablet), or back. */
function setPageHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get: () => hidden,
  });
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

describe("LessonCards", () => {
  // The clock and its timers: the lesson turns a card a second, and the
  // screens wait SETTLE_DELAY_MS before taking presses.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  });

  afterEach(() => {
    setPageHidden(false);
    vi.useRealTimers();
  });

  it("waits on the first picture, named by its word, until a grown-up taps Počni", () => {
    renderLesson();

    expect(picture("majica")).toBeInTheDocument();
    expect(status()).toHaveTextContent("majica, 1 od 10");
    expect(playButton("Počni")).toHaveClass("bg-kid-yellow");

    play(5);

    expect(picture("majica")).toBeInTheDocument();
  });

  it("has no arrows, switch, tap or swipe: the lesson plays itself (#350)", async () => {
    const { user } = renderLesson();

    for (const name of ["Dalje", "Nazad", "Slike", "Riječi"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    // Only the play button, and the sound button beside it (#397).
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Zvuk" })).toBeInTheDocument();
    await user.click(picture("majica"));
    await user.keyboard("{ArrowRight}");

    expect(picture("majica")).toBeInTheDocument();
  });

  it("plays each picture, then its word, then the next picture, a card a second", async () => {
    const { user } = renderLesson();

    await user.click(playButton("Počni"));
    expect(picture("majica")).toBeInTheDocument();

    play(1);
    expectWordAlone("majica");
    play(1);
    expect(picture("šorc")).toBeInTheDocument();
    play(1);
    expectWordAlone("šorc");
  });

  it("gives each card its whole second", async () => {
    const { user } = renderLesson();
    await user.click(playButton("Počni"));

    act(() => {
      vi.advanceTimersByTime(CARD_MS - 1);
    });
    expect(picture("majica")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expectWordAlone("majica");
  });

  it("stops on the card on Pauza, and goes on from it on Nastavi", async () => {
    const { user } = renderLesson();
    await goToCard(user, 3);

    await user.click(playButton("Pauza"));
    play(5);
    expect(picture("šorc")).toBeInTheDocument();
    expect(playButton("Nastavi")).toHaveClass("bg-kid-yellow");

    await user.click(playButton("Nastavi"));
    expect(playButton("Pauza")).toHaveClass("bg-white");
    play(1);
    expectWordAlone("šorc");
  });

  it("pauses itself when the page is hidden, so the child misses nothing", async () => {
    const { user } = renderLesson();
    await goToCard(user, 2);

    setPageHidden(true);
    play(5);
    setPageHidden(false);

    expectWordAlone("majica");
    expect(playButton("Nastavi")).toBeInTheDocument();
  });

  it("ends on Bravo! a second after the last word", async () => {
    const { user, onFinished } = renderLesson();

    await goToCard(user, LAST_CARD - 1);
    expect(picture("marama")).toBeInTheDocument();
    expect(onFinished).not.toHaveBeenCalled();

    play(1);
    expectWordAlone("marama");
    expect(status()).toHaveTextContent("marama, 10 od 10");
    expect(bravo()).not.toBeInTheDocument();
    expect(onFinished).toHaveBeenCalledTimes(1);

    play(1);

    expect(bravo()).toBeInTheDocument();
  });

  it("shows a row of ten dots, one per word, hidden from screen readers", () => {
    renderLesson();

    // Screen readers hear "1 od 10" in the status line instead.
    expect(screen.getByTestId("lesson-dots")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(dots()).toHaveLength(10);
    expect(
      dots().filter((dot) => dot.getAttribute("data-current") === "true"),
    ).toHaveLength(1);
    expect(currentDot()).toBe(1);
  });

  it("keeps a word's dot on for its picture and its word", async () => {
    const { user } = renderLesson();
    await user.click(playButton("Počni"));

    play(1);
    expect(currentDot()).toBe(1);
    play(1);
    expect(currentDot()).toBe(2);
    play(1);
    expect(currentDot()).toBe(2);

    play(LAST_CARD - 4);
    expect(currentDot()).toBe(10);
  });

  it("says the word and its place on both of its cards", async () => {
    const { user } = renderLesson();

    await goToCard(user, 5);
    expect(picture("haljina")).toBeInTheDocument();
    expect(status()).toHaveTextContent("haljina, 3 od 10");

    play(1);
    expectWordAlone("haljina");
    expect(status()).toHaveTextContent("haljina, 3 od 10");
  });

  it("tells the grown-up to read each word aloud", () => {
    renderLesson();

    expect(
      screen.getByText("Pročitajte djetetu svaku riječ naglas."),
    ).toBeInTheDocument();
  });

  it("ends with Bravo!, a way to watch again and a way back to the place", async () => {
    const { user } = renderLesson();

    await finishLesson(user);

    expect(bravo()).toHaveFocus();
    expect(watchAgainButton()).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Nazad na mjesto" }),
    ).toHaveAttribute("href", PLACE_HREF);
    // The lesson itself is gone: no card, dots or play button.
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByTestId("lesson-dots")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Pauza" }),
    ).not.toBeInTheDocument();
    // In the interface language: it inherits <html lang> (ADR 0011).
    expect(bravo()?.closest("[lang]")).toBeNull();
  });

  it("ends on the games' Bravo!, its yellow Igraj! leading to the first game (#342)", async () => {
    const { user } = renderLesson({
      nextHref: MEMORY_HREF,
      learnerName: "Mia",
    });

    await finishLesson(user);

    expect(screen.getByRole("heading", { name: "Bravo, Mia!" })).toHaveFocus();
    expect(screen.getByText("Sad je vrijeme za igru!")).toBeVisible();
    const link = screen.getByRole("link", { name: "Igraj!" });
    expect(link).toHaveAttribute("href", MEMORY_HREF);
    expect(link).toHaveClass("bg-kid-yellow");
    expect(watchAgainButton()).toHaveClass("bg-white");
    expect(screen.getByRole("link", { name: "Nazad na mjesto" })).toHaveClass(
      "bg-white",
    );
    // If the lesson's save failed, Memory may still be locked: its route
    // then shows GameUnavailable (memory/page.test.tsx), not the board.
  });

  it("calls onFinished once on reaching the last card, and not again on Bravo! or a second watch", async () => {
    const { user, onFinished } = renderLesson();

    await finishLesson(user);
    expect(onFinished).toHaveBeenCalledTimes(1);

    // Watching again plays at once, from word 1's picture, to Bravo! again.
    await user.click(watchAgainButton());
    play(LAST_CARD);
    settle();

    expect(bravo()).toBeInTheDocument();
    expect(onFinished).toHaveBeenCalledTimes(1);
  });

  it("does not call onFinished again when it changes on the Bravo! screen", async () => {
    const { user, onFinished, rerender } = renderLesson();
    await finishLesson(user);
    const later = vi.fn();

    rerender(
      <LessonCards
        words={makeWords()}
        placeHref={PLACE_HREF}
        onFinished={later}
      />,
    );

    expect(onFinished).toHaveBeenCalledTimes(1);
    expect(later).not.toHaveBeenCalled();
  });

  it("ignores the Bravo! buttons for a moment, so a tap meant for the lesson presses neither", async () => {
    const { user } = renderLesson();

    await goToCard(user, LAST_CARD + 1);
    await user.click(watchAgainButton());
    const link = screen.getByRole("link", { name: "Nazad na mjesto" });

    expect(bravo()).toBeInTheDocument();
    // fireEvent.click is false when the click's default (following the link)
    // was prevented.
    expect(fireEvent.click(link)).toBe(false);

    settle();
    await user.click(watchAgainButton());

    expect(picture("majica")).toBeInTheDocument();
  });

  it("starts once on a held Enter on Počni, however long it is held", async () => {
    const { user } = renderLesson();
    playButton("Počni").focus();

    // Held: one press, then the key's repeats.
    await user.keyboard("{Enter>5/}");

    expect(playButton("Pauza")).toHaveFocus();
  });

  it("does not let a held Enter on Watch again pause the lesson", async () => {
    const { user } = renderLesson();

    await finishLesson(user);
    watchAgainButton().focus();
    // The key's repeats land on Pauza, which now has the focus.
    await user.keyboard("{Enter>5/}");

    expect(playButton("Pauza")).toHaveFocus();
    expect(picture("majica")).toBeInTheDocument();
  });

  it("calls onFinished again on a new visit, as recording a lesson twice is harmless", async () => {
    const { user, onFinished, unmount } = renderLesson();
    await goToCard(user, LAST_CARD);
    unmount();

    // ADR 0006: recording is idempotent, so each visit reports.
    const again = renderLesson();
    await goToCard(again.user, LAST_CARD);

    expect(onFinished).toHaveBeenCalledTimes(1);
    expect(again.onFinished).toHaveBeenCalledTimes(1);
  });

  it("calls onFinished on the word of a one-word lesson, not on its picture", async () => {
    const { user, onFinished } = renderLesson({
      words: makeWords().slice(0, 1),
    });
    expect(onFinished).not.toHaveBeenCalled();

    await goToCard(user, 2);

    expectWordAlone("majica");
    expect(onFinished).toHaveBeenCalledTimes(1);
  });

  it("calls onFinished passed in only after Bravo! showed", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <LessonCards words={makeWords()} placeHref={PLACE_HREF} />,
    );
    await finishLesson(user);
    const onFinished = vi.fn();

    rerender(
      <LessonCards
        words={makeWords()}
        placeHref={PLACE_HREF}
        onFinished={onFinished}
      />,
    );

    expect(onFinished).toHaveBeenCalledTimes(1);
  });

  it("watches again from word 1's picture, playing, with the focus on Pauza", async () => {
    const { user } = renderLesson();

    await finishLesson(user);
    await user.click(watchAgainButton());

    expect(picture("majica")).toBeInTheDocument();
    expect(status()).toHaveTextContent("majica, 1 od 10");
    expect(currentDot()).toBe(1);
    expect(playButton("Pauza")).toHaveFocus();
    play(1);
    expectWordAlone("majica");
  });

  it("works without onFinished", async () => {
    const user = userEvent.setup();
    render(<LessonCards words={makeWords()} placeHref={PLACE_HREF} />);

    await finishLesson(user);

    expect(bravo()).toBeInTheDocument();
  });

  it("shows no writing on a picture card", () => {
    renderLesson();

    const card = picture("majica");
    expect(card).toHaveTextContent(/^$/);
    expect(within(card).queryByText("majica")).not.toBeInTheDocument();
    expect(card.querySelector("img")).toHaveAttribute(
      "src",
      "/media/words/0061.webp",
    );
  });

  it("fetches the first card's picture first, and offers both files to every picture", async () => {
    const { user } = renderLesson();

    const first = picture("majica").querySelector("img");
    expect(first).toHaveAttribute("fetchpriority", "high");
    expect(first).not.toHaveAttribute("loading");
    expect(first).toHaveAttribute(
      "srcset",
      "/media/words/0061-512.webp 512w, /media/words/0061.webp 1024w",
    );

    await goToCard(user, 3);

    const second = picture("šorc").querySelector("img");
    expect(second).not.toHaveAttribute("fetchpriority");
    expect(second).toHaveAttribute(
      "srcset",
      "/media/words/0062-512.webp 512w, /media/words/0062.webp 1024w",
    );
  });

  it("fetches the next word's picture ahead, on the picture and the word before it", async () => {
    // Files no other test uses: React keeps its preload links in the head.
    const words = makeWords().map((word) => ({
      ...word,
      imageUrl: `/ahead/${word.number}.webp`,
      imageUrl512: `/ahead/${word.number}-512.webp`,
    }));
    const { user } = renderLesson({ words });

    // Word 1's picture: word 2's picture is fetched, word 3's not yet.
    expect(preloaded()).toContain("/ahead/62.webp");
    expect(preloaded()).not.toContain("/ahead/63.webp");

    // Word 2's picture, then the word: word 3's picture is fetched.
    await goToCard(user, 3);
    expect(preloaded()).toContain("/ahead/63.webp");
    play(1);
    expectWordAlone("šorc");
    expect(preloaded()).not.toContain("/ahead/64.webp");
  });

  it("shows the placeholder art, without a letter, for a word with no picture", async () => {
    const { user } = renderLesson();

    await goToCard(user, 17);

    const card = picture("suknja");
    expect(card.querySelector("img")).toBeNull();
    expect(card.querySelector("svg")).not.toBeNull();
    expect(card).toHaveTextContent(/^$/);
  });

  it("shows the word alone, in lowercase and the content's language, after its picture", async () => {
    const { user } = renderLesson();

    await goToCard(user, 8);

    expectWordAlone("šešir");
    const word = wordCard("šešir");
    expect(word.closest("[lang]")).toHaveAttribute("lang", "sr-Latn-ME");
    expect(
      screen.queryByText("Šešir", { selector: "p" }),
    ).not.toBeInTheDocument();
  });

  it("renders nothing and leaves the arrow keys alone with no words", () => {
    const { container } = render(
      <LessonCards words={[]} placeHref={PLACE_HREF} />,
    );

    expect(container).toBeEmptyDOMElement();
    expect(fireEvent.keyDown(document, { key: "ArrowRight" })).toBe(true);
  });

  it("has no accessibility violations before it starts", async () => {
    vi.useRealTimers();
    const { container } = renderLesson();

    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no accessibility violations on the Bravo! screen", async () => {
    const { user, container } = renderLesson();
    await finishLesson(user);
    vi.useRealTimers();

    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no accessibility violations on a word, the last card, paused", async () => {
    const { user, container } = renderLesson();
    await goToCard(user, LAST_CARD);
    await user.click(playButton("Pauza"));
    vi.useRealTimers();

    expect(await axe(container)).toHaveNoViolations();
  });
});

// The word recordings (#397): see stubAudio.
describe("LessonCards sound", () => {
  let played: string[];
  let playCalls: AudioStub["play"];
  let playedMuted: string[];
  let pause: AudioStub["pause"];
  let ended: () => void;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    ({ played, playedMuted, play: playCalls, pause, ended } = stubAudio());
  });

  afterEach(() => {
    // Unmounted while pause() is still stubbed: unmounting stops the sound.
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function wordsWithSound(): LessonWord[] {
    return makeWords().map((word) => ({
      ...word,
      audioUrl: `/media/words/00${word.number}.mp3?v=1a2b3c4d`,
    }));
  }

  const MAJICA = "/media/words/0061.mp3?v=1a2b3c4d";

  const SORC = "/media/words/0062.mp3?v=1a2b3c4d";

  it("plays a word's recording on its picture card, not on its word card (#406)", async () => {
    const { user } = renderLesson({ words: wordsWithSound() });

    await user.click(playButton("Počni"));
    expect(picture("majica")).toBeInTheDocument();
    expect(played).toEqual([MAJICA]);

    ended();
    play(1);

    expectWordAlone("majica");
    expect(played).toEqual([MAJICA]);
  });

  // On iOS a loaded recording started muted and then unmuted, or played a
  // second time, ends at once, unheard.
  it("starts the first word on Počni with one play(), heard from the start", async () => {
    const { user } = renderLesson({ words: wordsWithSound() });

    await user.click(playButton("Počni"));

    expect(playCalls).toHaveBeenCalledTimes(1);
    expect(playedMuted).toEqual([]);
    expect(played).toEqual([MAJICA]);
  });

  it("loads the next word's recording on the word card before its picture", async () => {
    const { user } = renderLesson({ words: wordsWithSound() });
    const loaded = vi.spyOn(HTMLMediaElement.prototype, "src", "set");
    await goToCard(user, 1);
    ended();
    play(1);

    expectWordAlone("majica");
    expect(loaded).toHaveBeenLastCalledWith(SORC);
    play(1);

    expect(picture("šorc")).toBeInTheDocument();
    expect(played).toEqual([MAJICA, SORC]);
  });

  it("keeps a picture card's second when its recording is shorter", async () => {
    const { user } = renderLesson({ words: wordsWithSound() });
    await goToCard(user, 1);

    ended();
    expect(picture("majica")).toBeInTheDocument();
    play(1);

    expectWordAlone("majica");
  });

  it("holds a picture card until a longer recording ends, then gives the word its second", async () => {
    const { user } = renderLesson({ words: wordsWithSound() });
    await goToCard(user, 1);

    play(1);
    expect(picture("majica")).toBeInTheDocument();
    ended();
    expectWordAlone("majica");

    act(() => {
      vi.advanceTimersByTime(CARD_MS - 1);
    });
    expectWordAlone("majica");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(picture("šorc")).toBeInTheDocument();
  });

  it("goes on after one more second when a recording does not end", async () => {
    const { user } = renderLesson({ words: wordsWithSound() });
    await goToCard(user, 1);

    play(1);
    expect(picture("majica")).toBeInTheDocument();
    play(1);

    expectWordAlone("majica");
  });

  it("stops the recording on Pauza and plays it again from the start on Nastavi", async () => {
    const { user } = renderLesson({ words: wordsWithSound() });
    await goToCard(user, 1);
    pause.mockClear();

    await user.click(playButton("Pauza"));
    expect(pause).toHaveBeenCalled();
    await user.click(playButton("Nastavi"));

    expect(picture("majica")).toBeInTheDocument();
    expect(played).toEqual([MAJICA, MAJICA]);
  });

  it("plays nothing on a word card resumed with Nastavi", async () => {
    const { user } = renderLesson({ words: wordsWithSound() });
    await goToCard(user, 1);
    ended();
    play(1);
    expectWordAlone("majica");

    await user.click(playButton("Pauza"));
    await user.click(playButton("Nastavi"));

    expect(played).toEqual([MAJICA]);
  });

  it("stops the recording when the page is hidden, and plays it again on Nastavi", async () => {
    const { user } = renderLesson({ words: wordsWithSound() });
    await goToCard(user, 1);
    pause.mockClear();

    setPageHidden(true);
    expect(pause).toHaveBeenCalled();
    setPageHidden(false);
    await user.click(playButton("Nastavi"));

    expect(played).toEqual([MAJICA, MAJICA]);
  });

  it("plays nothing once its sound button turns the sound off", async () => {
    const { user } = renderLesson({ words: wordsWithSound() });
    const sound = screen.getByRole("button", { name: "Zvuk" });

    await user.click(sound);
    expect(sound).toHaveAttribute("aria-pressed", "false");
    await goToCard(user, 2);
    play(1);

    expect(played).toEqual([]);
    expect(picture("šorc")).toBeInTheDocument();
  });

  it("has no accessibility violations with its sound button", async () => {
    const { container } = renderLesson({ words: wordsWithSound() });

    expect(await axe(container)).toHaveNoViolations();
  });

  // On a phone the first word's file loads only on Počni, so it is heard a
  // while after the picture shows.
  describe("with a recording that starts late", () => {
    let started: () => void;

    beforeEach(() => {
      vi.restoreAllMocks();
      ({
        played,
        play: playCalls,
        pause,
        ended,
        started,
      } = stubAudio({
        startsLate: true,
      }));
    });

    it("holds the picture until its word is heard, then gives it its whole second", async () => {
      const { user } = renderLesson({ words: wordsWithSound() });
      await goToCard(user, 1);

      play(SOUND_START_TICKS);
      expect(picture("majica")).toBeInTheDocument();
      started();
      ended();

      act(() => {
        vi.advanceTimersByTime(CARD_MS - 1);
      });
      expect(picture("majica")).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expectWordAlone("majica");
      expect(played).toEqual([MAJICA]);
    });

    // A file that cannot load ends unheard: "error" and "ended" are one to
    // the lesson.
    it("goes on at once when a recording that held its picture ends unheard", async () => {
      const { user } = renderLesson({ words: wordsWithSound() });
      await goToCard(user, 1);
      play(1);
      expect(picture("majica")).toBeInTheDocument();

      ended();

      expectWordAlone("majica");
    });

    it("goes on in silence when the recording is never heard", async () => {
      const { user } = renderLesson({ words: wordsWithSound() });
      await goToCard(user, 1);
      pause.mockClear();

      play(SOUND_START_TICKS);
      expect(picture("majica")).toBeInTheDocument();
      play(1);

      expectWordAlone("majica");
      expect(pause).toHaveBeenCalled();
    });
  });
});

describe("LessonCards, in English (ADR 0011)", () => {
  it("is in English around the Montenegrin word", () => {
    render(<LessonCards words={makeWords()} placeHref={PLACE_HREF} />, {
      locale: "en",
    });

    expect(
      screen.getByText("Read each word aloud to your child."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/, 1 of \d+$/);
    expect(
      within(screen.getByRole("status")).getByText("majica"),
    ).toHaveAttribute("lang", "sr-Latn-ME");
  });
});

describe("LessonCards in the counting chapter (#374)", () => {
  // "Brojimo" in Berane: words 281 (jedan) to 290 (deset), all with pictures.
  const COUNTING = [
    "jedan",
    "dva",
    "tri",
    "četiri",
    "pet",
    "šest",
    "sedam",
    "osam",
    "devet",
    "deset",
  ];

  function countingWords(): LessonWord[] {
    return COUNTING.map((text, index) => {
      const number = 281 + index;
      return {
        id: `word-${number}`,
        number,
        text,
        // Files no other test uses: React keeps its preload links in the head.
        imageUrl: `/counting/${number}.webp`,
        imageUrl512: `/counting/${number}-512.webp`,
      };
    });
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows each word's numeral in place of its picture, still named by the word", async () => {
    const { user } = renderLesson({ words: countingWords() });

    expect(picture("jedan")).toHaveTextContent("1");
    expect(picture("jedan").querySelector("img")).toBeNull();

    await goToCard(user, 19);
    expect(picture("deset")).toHaveTextContent("10");
    expect(picture("deset").querySelector("img")).toBeNull();
  });

  it("fetches no picture ahead for a word that shows its numeral", () => {
    renderLesson({ words: countingWords() });

    expect(preloaded()).not.toContain("/counting/");
  });

  it("keeps the pictures of every other chapter", () => {
    renderLesson();

    expect(picture("majica").querySelector("img")).not.toBeNull();
    expect(picture("majica")).not.toHaveTextContent(/\d/);
  });
});
