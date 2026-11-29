import { describe, expect, it } from "vitest";

import {
  cardIndex,
  cardPositionLabel,
  currentCard,
  INITIAL_LESSON,
  isFirstCard,
  isLastCard,
  type LessonAction,
  lessonReducer,
  type LessonState,
} from "./lesson";

const START = { type: "play" } as const;
const PAUSE = { type: "pause" } as const;
const TICK = { type: "tick" } as const;
const RESTART = { type: "restart" } as const;

// `wordCount` is the number of words: the lesson has two cards per word.
function run(
  wordCount: number,
  state: LessonState,
  ...actions: LessonAction[]
): LessonState {
  return actions.reduce(
    (current, action) => lessonReducer(current, action, wordCount),
    state,
  );
}

/** The state after Start and then `ticks` seconds of play. */
function after(ticks: number, wordCount: number): LessonState {
  return run(
    wordCount,
    INITIAL_LESSON,
    START,
    ...Array<LessonAction>(ticks).fill(TICK),
  );
}

describe("lessonReducer", () => {
  it("waits on word 1's picture until it is started", () => {
    expect(INITIAL_LESSON).toEqual({
      index: 0,
      phase: "ready",
      finished: false,
    });
    expect(currentCard(INITIAL_LESSON, 3)).toEqual({
      wordIndex: 0,
      face: "picture",
    });
    // A tick before Start turns nothing.
    expect(lessonReducer(INITIAL_LESSON, TICK, 3)).toBe(INITIAL_LESSON);
  });

  it("plays each picture, then its word, then the next picture, a card a tick", () => {
    const cards = Array.from({ length: 6 }, (_, ticks) =>
      currentCard(after(ticks, 3), 3),
    );

    expect(after(0, 3).phase).toBe("playing");
    expect(cards).toEqual([
      { wordIndex: 0, face: "picture" },
      { wordIndex: 0, face: "word" },
      { wordIndex: 1, face: "picture" },
      { wordIndex: 1, face: "word" },
      { wordIndex: 2, face: "picture" },
      { wordIndex: 2, face: "word" },
    ]);
  });

  it("stops on the card where it is paused, and goes on from it", () => {
    const paused = run(3, after(3, 3), PAUSE);

    expect(paused).toEqual({ index: 3, phase: "paused", finished: false });
    expect(run(3, paused, TICK, TICK)).toBe(paused);
    expect(run(3, paused, START, TICK).index).toBe(4);
  });

  it("ignores Pause before Start, and Start while it plays", () => {
    expect(lessonReducer(INITIAL_LESSON, PAUSE, 3)).toBe(INITIAL_LESSON);
    const playing = after(1, 3);
    expect(lessonReducer(playing, START, 3)).toBe(playing);
  });

  it("finishes on the tick after the last word, not after the last picture", () => {
    expect(after(4, 3).finished).toBe(false);
    expect(after(5, 3).finished).toBe(false);
    expect(after(6, 3)).toEqual({ index: 5, phase: "ready", finished: true });
  });

  it("goes nowhere from the end but back to word 1's picture, playing", () => {
    const end = after(6, 3);

    expect(run(3, end, TICK, START, PAUSE)).toBe(end);
    expect(lessonReducer(end, RESTART, 3)).toEqual({
      index: 0,
      phase: "playing",
      finished: false,
    });
  });

  it("ignores Watch again during the lesson", () => {
    const second = after(1, 3);

    expect(lessonReducer(second, RESTART, 3)).toBe(second);
  });

  it("stays put with no words", () => {
    expect(run(0, INITIAL_LESSON, START, TICK, PAUSE, RESTART)).toBe(
      INITIAL_LESSON,
    );
  });

  it("finishes from the last card there is when the words have become fewer", () => {
    // Word 10's word card, but the chapter now has 8 words: 16 cards.
    const twentieth: LessonState = {
      index: 19,
      phase: "playing",
      finished: false,
    };

    expect(lessonReducer(twentieth, TICK, 8)).toEqual({
      index: 15,
      phase: "ready",
      finished: true,
    });
  });
});

describe("cardIndex, isFirstCard and isLastCard", () => {
  it("know the lesson's first card", () => {
    expect(isFirstCard(INITIAL_LESSON, 2)).toBe(true);
    expect(isFirstCard(after(1, 2), 2)).toBe(false);
  });

  it("know the lesson's last card: the last word's word card", () => {
    expect(isLastCard(after(2, 2), 2)).toBe(false);
    expect(isLastCard(after(3, 2), 2)).toBe(true);
    expect(isLastCard({ ...INITIAL_LESSON, index: 19 }, 8)).toBe(true);
  });

  it("make a one-word lesson two cards long", () => {
    expect(isLastCard(INITIAL_LESSON, 1)).toBe(false);
    expect(isLastCard(after(1, 1), 1)).toBe(true);
  });

  it("keep the card within the cards there are", () => {
    expect(cardIndex({ ...INITIAL_LESSON, index: 19 }, 8)).toBe(15);
    expect(cardIndex(INITIAL_LESSON, 0)).toBe(0);
  });
});

describe("cardPositionLabel", () => {
  it("counts the words from one, in Montenegrin, the same on a word's two cards", () => {
    expect(cardPositionLabel(after(4, 10), 10)).toBe("3 od 10");
    expect(cardPositionLabel(after(5, 10), 10)).toBe("3 od 10");
  });
});
