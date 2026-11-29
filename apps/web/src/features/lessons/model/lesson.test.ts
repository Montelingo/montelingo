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

const NEXT = { type: "next" } as const;
const BACK = { type: "back" } as const;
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

/** The state after `steps` presses of Next from the start. */
function after(steps: number, wordCount: number): LessonState {
  return run(
    wordCount,
    INITIAL_LESSON,
    ...Array<LessonAction>(steps).fill(NEXT),
  );
}

describe("lessonReducer", () => {
  it("starts on the first card, word 1's picture", () => {
    expect(INITIAL_LESSON).toEqual({ index: 0, finished: false });
    expect(currentCard(INITIAL_LESSON, 3)).toEqual({
      wordIndex: 0,
      face: "picture",
    });
  });

  it("shows each picture, then its word, then the next picture", () => {
    const cards = Array.from({ length: 6 }, (_, steps) =>
      currentCard(after(steps, 3), 3),
    );

    expect(cards).toEqual([
      { wordIndex: 0, face: "picture" },
      { wordIndex: 0, face: "word" },
      { wordIndex: 1, face: "picture" },
      { wordIndex: 1, face: "word" },
      { wordIndex: 2, face: "picture" },
      { wordIndex: 2, face: "word" },
    ]);
  });

  it("goes back one card at a time: from a word to its picture", () => {
    const word2 = after(3, 3);

    expect(currentCard(lessonReducer(word2, BACK, 3), 3)).toEqual({
      wordIndex: 1,
      face: "picture",
    });
    expect(currentCard(run(3, word2, BACK, BACK), 3)).toEqual({
      wordIndex: 0,
      face: "word",
    });
  });

  it("stays on the first card on Back", () => {
    expect(lessonReducer(INITIAL_LESSON, BACK, 10)).toBe(INITIAL_LESSON);
  });

  it("finishes on Next from the last word, not from the last picture", () => {
    const lastPicture = after(4, 3);
    const lastWord = after(5, 3);

    expect(lastPicture.finished).toBe(false);
    expect(lastWord.finished).toBe(false);
    expect(lessonReducer(lastWord, NEXT, 3)).toEqual({
      index: 5,
      finished: true,
    });
  });

  it("goes nowhere from the end but back to word 1's picture", () => {
    const end = after(6, 3);

    expect(end.finished).toBe(true);
    expect(run(3, end, NEXT, BACK)).toBe(end);
    expect(lessonReducer(end, RESTART, 3)).toEqual(INITIAL_LESSON);
  });

  it("ignores Watch again during the lesson", () => {
    const second = after(1, 3);

    expect(lessonReducer(second, RESTART, 3)).toBe(second);
  });

  it("stays put with no words", () => {
    expect(run(0, INITIAL_LESSON, NEXT, BACK, RESTART)).toBe(INITIAL_LESSON);
  });

  it("moves from the last card there is when the words have become fewer", () => {
    // Word 10's word card, but the chapter now has 8 words: 16 cards.
    const twentieth: LessonState = { index: 19, finished: false };

    expect(lessonReducer(twentieth, BACK, 8).index).toBe(14);
    expect(lessonReducer(twentieth, NEXT, 8)).toEqual({
      index: 15,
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
    expect(isLastCard({ index: 19, finished: false }, 8)).toBe(true);
  });

  it("make a one-word lesson two cards long", () => {
    expect(isLastCard(INITIAL_LESSON, 1)).toBe(false);
    expect(isLastCard(after(1, 1), 1)).toBe(true);
  });

  it("keep the card within the cards there are", () => {
    expect(cardIndex({ index: 19, finished: false }, 8)).toBe(15);
    expect(cardIndex(INITIAL_LESSON, 0)).toBe(0);
  });
});

describe("cardPositionLabel", () => {
  it("counts the words from one, in Montenegrin, the same on a word's two cards", () => {
    expect(cardPositionLabel(after(4, 10), 10)).toBe("3 od 10");
    expect(cardPositionLabel(after(5, 10), 10)).toBe("3 od 10");
  });
});
