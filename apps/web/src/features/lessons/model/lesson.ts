// A chapter's lesson, Doman style (#129, #130, #350, ADR 0006). Pure
// functions, no React: `LessonCards` drives `lessonReducer` with
// `useReducer`. Each word gives two cards, its picture then the word itself,
// each alone on its card: picture 1, word 1, picture 2, word 2, and so on.
// Once started, the lesson plays itself, a card a second (`CARD_MS`): the
// component sends a `tick` each second while it plays, and Pause stops it.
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
  /** The word's recording (#397), played on its picture card (#406); none: silence. */
  audioUrl?: string | null;
};

/** What one card shows: a word's picture alone, or the word alone. */
export type LessonFace = "picture" | "word";

/** The card on screen: which word, from 0, and which of its two cards. */
export type LessonCard = { wordIndex: number; face: LessonFace };

/**
 * `ready`: waiting on word 1's picture for Start. `playing`: a card a tick.
 * `paused`: stopped on the card on screen until it is played again.
 */
export type LessonPhase = "ready" | "playing" | "paused";

export type LessonState = {
  /**
   * The card on screen, from 0, two per word. Read it through `currentCard`
   * (or `cardIndex`), which keep it within the words there are.
   */
  index: number;
  phase: LessonPhase;
  /** Past the last card: the "Bravo!" screen is showing. */
  finished: boolean;
};

export type LessonAction =
  /** Start, or go on after a pause. */
  | { type: "play" }
  | { type: "pause" }
  /** A second has passed: the next card, or "Bravo!" after the last. */
  | { type: "tick" }
  /** "Watch again": word 1's picture, playing at once. */
  | { type: "restart" };

export const INITIAL_LESSON: LessonState = {
  index: 0,
  phase: "ready",
  finished: false,
};

/**
 * How long each card stays on screen while the lesson plays: Doman's second.
 * A picture card whose recording is longer stays until it ends (#397), but no
 * more than a second longer: `SOUND_GRACE_TICKS` more ticks.
 */
export const CARD_MS = 1000;

/** The ticks a picture card waits for its recording to end, past its second. */
export const SOUND_GRACE_TICKS = 1;

/**
 * The ticks a picture card waits for its recording to start, past its second.
 * On a phone the first word's file loads only on Počni (iOS loads nothing
 * before a tap), so it can start late; the card waits for it rather than
 * going on in silence, but no more than this when the network is gone.
 */
export const SOUND_START_TICKS = 4;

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
    case "play":
      return state.phase === "playing" ? state : { ...state, phase: "playing" };
    case "pause":
      return state.phase === "playing" ? { ...state, phase: "paused" } : state;
    case "tick":
      if (state.phase !== "playing") {
        return state;
      }
      // The tick after the last card ends the lesson.
      return isLastCard(state, wordCount)
        ? { index, phase: "ready", finished: true }
        : { ...state, index: index + 1 };
    case "restart":
      return state.finished ? { ...INITIAL_LESSON, phase: "playing" } : state;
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
