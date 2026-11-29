import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

import type { LessonWord } from "../model/lesson";
import {
  LESSON_DONE,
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
// after it the word itself. Ten words make twenty cards.
const LAST_CARD = 20;

/** Presses Next from card 1 until `card` is on screen. */
async function goToCard(user: User, card: number) {
  settle();
  const next = nextButton();
  for (let step = 1; step < card; step += 1) {
    await user.click(next);
  }
}

/** Presses Next from card 1 through the last card, to "Bravo!". */
async function finishLesson(user: User) {
  await goToCard(user, LAST_CARD + 1);
  settle();
}

function nextButton() {
  return screen.getByRole("button", { name: "Dalje" });
}

function backButton() {
  return screen.getByRole("button", { name: "Nazad" });
}

function watchAgainButton() {
  return screen.getByRole("button", { name: "Pogledaj ponovo" });
}

function picture(name: string) {
  return screen.getByRole("img", { name });
}

/** The word card's text: `text`, written on the card. */
function wordCard(text: string) {
  return screen.getByText(text);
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

function swipe(element: Element, fromX: number, toX: number) {
  fireEvent.touchStart(element, {
    touches: [{ clientX: fromX, clientY: 200 }],
  });
  fireEvent.touchMove(element, { touches: [{ clientX: toX, clientY: 200 }] });
  fireEvent.touchEnd(element, { touches: [] });
}

describe("LessonCards", () => {
  // Only the clock: the screens wait SETTLE_DELAY_MS before taking presses.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts on the first picture, named by its word, word 1 of 10, with no switch", () => {
    renderLesson();

    expect(picture("majica")).toBeInTheDocument();
    expect(status()).toHaveTextContent("majica, 1 od 10");
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Slike" }),
    ).not.toBeInTheDocument();
  });

  it("shows each picture, then its word, then the next picture (#350)", async () => {
    const { user } = renderLesson();

    await user.click(nextButton());
    expectWordAlone("majica");

    await user.click(nextButton());
    expect(picture("šorc")).toBeInTheDocument();

    await user.click(nextButton());
    expectWordAlone("šorc");
  });

  it("goes back one card at a time: from a picture to the word before, from a word to its picture", async () => {
    const { user } = renderLesson();
    await goToCard(user, 4);

    await user.click(backButton());
    expect(picture("šorc")).toBeInTheDocument();

    await user.click(backButton());
    expectWordAlone("majica");
  });

  it("moves forward on a tap of the card", async () => {
    const { user } = renderLesson();

    await user.click(picture("majica"));
    await user.click(wordCard("majica"));

    expect(picture("šorc")).toBeInTheDocument();
  });

  it("moves forward on a swipe left, and back on a swipe right", () => {
    renderLesson();

    swipe(picture("majica"), 400, 100);
    expectWordAlone("majica");

    swipe(wordCard("majica"), 100, 400);
    expect(picture("majica")).toBeInTheDocument();
  });

  it("moves with the arrow keys", async () => {
    const { user } = renderLesson();

    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(picture("šorc")).toBeInTheDocument();

    await user.keyboard("{ArrowLeft}");
    expectWordAlone("majica");
  });

  it("stays on the first card on Back, which says it does nothing there", async () => {
    const { user } = renderLesson();

    expect(backButton()).toHaveAttribute("aria-disabled", "true");
    expect(nextButton()).toHaveAttribute("aria-disabled", "false");

    await user.click(backButton());
    await user.keyboard("{ArrowLeft}");

    expect(picture("majica")).toBeInTheDocument();
    expect(status()).toHaveTextContent("majica, 1 od 10");
  });

  it("ends the lesson on Next from the last word, not from the last picture", async () => {
    const { user, onFinished } = renderLesson();

    await goToCard(user, LAST_CARD - 1);
    expect(picture("marama")).toBeInTheDocument();
    expect(onFinished).not.toHaveBeenCalled();

    await user.click(nextButton());
    expectWordAlone("marama");
    expect(status()).toHaveTextContent("marama, 10 od 10");
    expect(nextButton()).toHaveAttribute("aria-disabled", "false");
    expect(bravo()).not.toBeInTheDocument();
    expect(onFinished).toHaveBeenCalledTimes(1);

    await user.click(nextButton());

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

    await user.click(nextButton());
    expect(currentDot()).toBe(1);

    await user.click(nextButton());
    expect(currentDot()).toBe(2);
    await user.click(nextButton());
    expect(currentDot()).toBe(2);

    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(currentDot()).toBe(1);

    // From card 2: one press fewer reaches the last card.
    await goToCard(user, LAST_CARD - 1);
    expect(currentDot()).toBe(10);
  });

  it("says the word and its place on both of its cards", async () => {
    const { user } = renderLesson();

    await goToCard(user, 5);
    expect(picture("haljina")).toBeInTheDocument();
    expect(status()).toHaveTextContent("haljina, 3 od 10");

    await user.click(nextButton());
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
    // The lesson itself is gone: no card, dots or arrows.
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByTestId("lesson-dots")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Dalje" }),
    ).not.toBeInTheDocument();
    expect(bravo()?.closest("[lang]")).toHaveAttribute("lang", "sr-Latn-ME");
  });

  it("ends on the games' Bravo!, its yellow Igraj! leading to the first game (#342)", async () => {
    const { user } = renderLesson({
      nextHref: MEMORY_HREF,
      learnerName: "Mia",
    });

    await finishLesson(user);

    expect(screen.getByRole("heading", { name: "Bravo, Mia!" })).toHaveFocus();
    expect(screen.getByText(LESSON_DONE)).toBeVisible();
    const play = screen.getByRole("link", { name: "Igraj!" });
    expect(play).toHaveAttribute("href", MEMORY_HREF);
    expect(play).toHaveClass("bg-kid-yellow");
    expect(watchAgainButton()).toHaveClass("bg-white");
    expect(screen.getByRole("link", { name: "Nazad na mjesto" })).toHaveClass(
      "bg-white",
    );
    // If the lesson's save failed, Memory may still be locked: its route
    // then shows GameUnavailable (memory/page.test.tsx), not the board.
  });

  it("calls onFinished once on reaching the last card, and not again on Bravo! or a second watch", async () => {
    const { user, onFinished } = renderLesson();

    await goToCard(user, LAST_CARD - 1);
    expect(onFinished).not.toHaveBeenCalled();

    await user.click(nextButton());
    expect(onFinished).toHaveBeenCalledTimes(1);

    // Back and on to the last card again, then Bravo!.
    await user.click(backButton());
    await user.click(nextButton());
    await user.click(nextButton());
    expect(bravo()).toBeInTheDocument();
    expect(onFinished).toHaveBeenCalledTimes(1);

    // The arrow keys do nothing on the Bravo! screen.
    await user.keyboard("{ArrowRight}{ArrowLeft}");
    expect(bravo()).toBeInTheDocument();

    settle();
    await user.click(watchAgainButton());
    await finishLesson(user);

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

  it("ignores the Bravo! buttons for a moment, so the tap after the last card presses neither", async () => {
    const { user } = renderLesson();

    await goToCard(user, LAST_CARD);
    await user.click(nextButton());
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

  it("turns one card on a held Enter on Next, however long it is held", async () => {
    const { user } = renderLesson();
    nextButton().focus();

    // Held: one press, then the key's repeats.
    await user.keyboard("{Enter>5/}");
    expectWordAlone("majica");

    settle();
    settle();
    await user.keyboard("{Enter>5/}");
    expect(picture("šorc")).toBeInTheDocument();
  });

  it("does not let a held Enter on Watch again skip cards", async () => {
    const { user } = renderLesson();

    await finishLesson(user);
    watchAgainButton().focus();
    // The key's repeats land on Next, which now has the focus.
    await user.keyboard("{Enter>5/}");

    expect(nextButton()).toHaveFocus();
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
    const user = userEvent.setup();
    const onFinished = vi.fn();
    render(
      <LessonCards
        words={makeWords().slice(0, 1)}
        placeHref={PLACE_HREF}
        onFinished={onFinished}
      />,
    );
    expect(onFinished).not.toHaveBeenCalled();

    await user.click(nextButton());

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

  it("watches again from word 1's picture, with the focus on Next", async () => {
    const { user } = renderLesson();

    await finishLesson(user);
    expect(bravo()).toBeInTheDocument();
    await user.click(watchAgainButton());

    expect(picture("majica")).toBeInTheDocument();
    expect(status()).toHaveTextContent("majica, 1 od 10");
    expect(currentDot()).toBe(1);
    expect(nextButton()).toHaveFocus();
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
    expect(screen.queryByText("majica")).not.toBeInTheDocument();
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
    await user.click(nextButton());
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
    expect(screen.queryByText("Šešir")).not.toBeInTheDocument();
  });

  it("moves back on a mouse drag to the right, without the click counting as Next", async () => {
    const { user } = renderLesson();
    await goToCard(user, 3);
    const card = picture("šorc");

    fireEvent.mouseDown(card, { clientX: 100, clientY: 200 });
    fireEvent.mouseMove(document, { clientX: 400, clientY: 200 });
    fireEvent.mouseUp(document, { clientX: 400, clientY: 200 });
    fireEvent.click(card);

    expectWordAlone("majica");
  });

  it("renders nothing and leaves the arrow keys alone with no words", () => {
    const { container } = render(
      <LessonCards words={[]} placeHref={PLACE_HREF} />,
    );

    expect(container).toBeEmptyDOMElement();
    expect(fireEvent.keyDown(document, { key: "ArrowRight" })).toBe(true);
  });

  it("has no accessibility violations on a picture", async () => {
    const { container } = renderLesson();

    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no accessibility violations on the Bravo! screen", async () => {
    const { user, container } = renderLesson();

    await finishLesson(user);

    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no accessibility violations on a word, the last card", async () => {
    const { user, container } = renderLesson();

    await goToCard(user, LAST_CARD);

    expect(await axe(container)).toHaveNoViolations();
  });
});
