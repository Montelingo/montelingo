// A chapter's lesson, Doman style (#129, #130, #350, ADR 0006). Pure
// functions, no React: `LessonCards` drives `lessonReducer` with
// `useReducer`. Each word gives two cards, its picture then the word itself,
// each alone on its card: picture 1, word 1, picture 2, word 2, and so on.
// The number of words, `wordCount`, is passed in rather than stored, so it is
// never stale.

/** What the lesson needs of a word. A chapter's words fit as they are. */
export type LessonWord = {
  id: string;
  /** Recording number: keys the placeholder art when there is no picture. */
  number: number;
  text: string;
  imageUrl: string | null;
  /** The 512 px picture (#206); `null` when the API sent none. */
  imageUrl512: string | null;
};

/** What one card shows: a word's picture alone, or the word alone. */
export type LessonFace = "picture" | "word";

/** The card on screen: which word, from 0, and which of its two cards. */
export type LessonCard = { wordIndex: number; face: LessonFace };

export type LessonState = {
  /**
   * The card on screen, from 0, two per word. Read it through `currentCard`
   * (or `cardIndex`), which keep it within the words there are.
   */
  index: number;
  /** Past the last card: the "Bravo!" screen is showing. */
  finished: boolean;
};

export type LessonAction =
  | { type: "next" }
  | { type: "back" }
  /** "Watch again": word 1's picture. */
  | { type: "restart" };

export const INITIAL_LESSON: LessonState = { index: 0, finished: false };

/** Each word's cards: its picture, then the word. */
const CARDS_PER_WORD = 2;

export function lessonReducer(
  state: LessonState,
  action: LessonAction,
  wordCount: number,
): LessonState {
  if (wordCount === 0 || (state.finished && action.type !== "restart")) {
    // "Bravo!" leads only back to the first card.
    return state;
  }
  const index = cardIndex(state, wordCount);
  switch (action.type) {
    case "next":
      // Next on the last card ends the lesson.
      return isLastCard(state, wordCount)
        ? { index, finished: true }
        : { ...state, index: index + 1 };
    case "back":
      return index === 0 ? state : { ...state, index: index - 1 };
    case "restart":
      return state.finished ? INITIAL_LESSON : state;
  }
}

/**
 * The card on screen, within the lesson's cards (two for each of its
 * `wordCount` words), even when the words have become fewer since the card
 * was chosen.
 */
export function cardIndex(state: LessonState, wordCount: number): number {
  return Math.max(0, Math.min(state.index, wordCount * CARDS_PER_WORD - 1));
}

/** The word on screen, and whether its picture or the word is showing. */
export function currentCard(state: LessonState, wordCount: number): LessonCard {
  const index = cardIndex(state, wordCount);
  return {
    wordIndex: Math.floor(index / CARDS_PER_WORD),
    face: index % CARDS_PER_WORD === 0 ? "picture" : "word",
  };
}

export function isFirstCard(state: LessonState, wordCount: number): boolean {
  return cardIndex(state, wordCount) === 0;
}

export function isLastCard(state: LessonState, wordCount: number): boolean {
  return cardIndex(state, wordCount) === wordCount * CARDS_PER_WORD - 1;
}

/**
 * The word's place in the lesson, as screen readers hear it: "3 od 10", the
 * same on its picture and on its word.
 */
export function cardPositionLabel(
  state: LessonState,
  wordCount: number,
): string {
  return `${currentCard(state, wordCount).wordIndex + 1} od ${wordCount}`;
}
