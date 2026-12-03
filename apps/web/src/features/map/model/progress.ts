import type { Schemas } from "@app/api-client";

import type { MapElementState, ServerMapState } from "./map-state";

type ProgressEntry = { readonly id: string; readonly state: ServerMapState };

/** A place's state and its stars, 0 to `STARS_PER_PLACE` (ADR 0009). */
type LocationEntry = ProgressEntry & { readonly stars: number };

/** The most stars a place gives: one for its lessons, one for each game. */
export const STARS_PER_PLACE = 3;

/** A chapter's games, in the order the server lists them (ADR 0006). */
export type GameId = Schemas["GameState"]["id"];

/**
 * The games the Riječi tab practises: every chapter game, and Sastavi riječi
 * (`spell`), which no chapter has (#294), so it never gets a card, a lock or
 * a star.
 */
export type PracticeGameId = GameId | "spell";

/** A game's state. Only the server decides it: `locked` until the lesson is done. */
export type GameState = Schemas["GameState"]["state"];

/**
 * What a locked game says on its own screen when it is opened by URL, still in
 * English. Its card on the place's screen says the catalogs'
 * `map.gameStates.locked`; this moves there too with the games' text (#321).
 */
export const LOCKED_GAME_MESSAGE = "First watch the lesson";

/**
 * A chapter's lesson and games, as the server decided them (ADR 0006). The
 * frontend never computes a lock: it draws these.
 */
export type ChapterState = {
  readonly id: string;
  /** `done` once the lesson has been seen to its last card. */
  readonly lesson: Schemas["ChapterState"]["lesson"];
  /** Always `memory`, then `match`. */
  readonly games: readonly { readonly id: GameId; readonly state: GameState }[];
};

/** What the child has collected, as the server counted it (#175, ADR 0005). */
export type ProgressCounts = {
  /** The words of every chapter whose lesson is `done`. */
  readonly wordsLearned: number;
  /** The places that are `completed`, one sticker each. */
  readonly stickers: number;
  /** Every place's stars, added up (ADR 0009). */
  readonly stars: number;
  /** Every heart the player has earned by practising (ADR 0009). */
  readonly hearts: number;
};

/**
 * The account's state for every region and location, and for the chapters of
 * every place that is not locked, as the server decided it, with its counts.
 */
export type Progress = {
  readonly regions: readonly ProgressEntry[];
  readonly locations: readonly LocationEntry[];
  readonly chapters: readonly ChapterState[];
  readonly counts: ProgressCounts;
};

/**
 * What `getProgress()` resolves to. A failure is a value, not a throw, so the
 * content can still render, with every place in the error state. (A `401` is
 * thrown: signed out is not a failure to read progress.)
 */
export type ProgressResult =
  | { status: "ready"; progress: Progress }
  | { status: "error" };

/** A content item with the state to draw it in. */
export type WithState<Item> = Item & { state: MapElementState };

type Identified = { id: string };

export function toProgress(data: Schemas["ProgressState"]): Progress {
  return {
    regions: data.regions.map(({ id, state }) => ({ id, state })),
    locations: data.locations.map(({ id, state, stars }) => ({
      id,
      state,
      stars,
    })),
    chapters: data.chapters.map(({ id, lesson, games }) => ({
      id,
      lesson,
      games: games.map((game) => ({ id: game.id, state: game.state })),
    })),
    counts: {
      wordsLearned: data.counts.words_learned,
      stickers: data.counts.stickers,
      stars: data.counts.stars,
      hearts: data.counts.hearts,
    },
  };
}

/**
 * Every place's stars as the server counted them, by place id, or `null`
 * when progress failed: then no place's stars are known. The frontend never
 * counts a star (ADR 0005).
 */
export function starsByPlace(
  progress: ProgressResult,
): ReadonlyMap<string, number> | null {
  if (progress.status !== "ready") {
    return null;
  }
  return new Map(
    progress.progress.locations.map(({ id, stars }) => [id, stars]),
  );
}

/**
 * How much of a chapter is finished: its lesson and each of its games is one
 * step. Only counts what the server sent; it never decides a lock.
 */
export function chapterSteps({ lesson, games }: ChapterState): {
  done: number;
  total: number;
} {
  const playedGames = games.filter(({ state }) => state === "completed").length;
  return {
    done: (lesson === "done" ? 1 : 0) + playedGames,
    total: 1 + games.length,
  };
}

/** What a chapter's screen marks as the thing to do next. */
export type NextActivity = "lesson" | GameId;

/**
 * The chapter's next step (#344): the lesson while it is not done, then the
 * first game the server has opened and the child has not completed, then
 * nothing. Read from the server's state only: a locked game is never next,
 * and a chapter with no state (`null`) has no next step.
 */
export function nextActivity(state: ChapterState | null): NextActivity | null {
  if (state === null) {
    return null;
  }
  if (state.lesson !== "done") {
    return "lesson";
  }
  return state.games.find((game) => game.state === "available")?.id ?? null;
}

/** A chapter with its lesson and games' state, `null` when progress has none. */
export type WithChapterState<Chapter> = Chapter & {
  chapterState: ChapterState | null;
};

/**
 * Gives every chapter its state from progress, keeping content order. A
 * chapter progress has no entry for, or every chapter when progress failed,
 * gets `null`: its state is not known, and only the server decides it.
 */
export function joinChapterStates<Chapter extends Identified>(
  chapters: readonly Chapter[],
  progress: ProgressResult,
): WithChapterState<Chapter>[] {
  const entries = progress.status === "ready" ? progress.progress.chapters : [];
  const states = new Map(entries.map((state) => [state.id, state]));
  return chapters.map((chapter) => ({
    ...chapter,
    chapterState: states.get(chapter.id) ?? null,
  }));
}

/**
 * Gives every region and location its state from progress, keeping content
 * order. Content decides what is shown: a progress entry for an id that is not
 * in the content is ignored, and an item progress has no entry for is
 * `loading`, never `available`, because only the server opens a place
 * (ADR 0005). When progress failed, every item is `error`.
 */
export function joinProgress<
  Region extends Identified,
  Location extends Identified,
>(
  content: { regions: readonly Region[]; locations: readonly Location[] },
  progress: ProgressResult,
): { regions: WithState<Region>[]; locations: WithState<Location>[] } {
  const ready = progress.status === "ready" ? progress.progress : null;
  return {
    regions: attachStates(content.regions, ready?.regions),
    locations: attachStates(content.locations, ready?.locations),
  };
}

// Without entries (progress failed), every item is `error`.
function attachStates<Item extends Identified>(
  items: readonly Item[],
  entries: readonly ProgressEntry[] | undefined,
): WithState<Item>[] {
  if (entries === undefined) {
    return items.map((item) => ({ ...item, state: "error" }));
  }
  const states = new Map(entries.map(({ id, state }) => [id, state]));
  return items.map((item) => ({
    ...item,
    state: states.get(item.id) ?? "loading",
  }));
}

const NEXT_PLACE_STATES: ReadonlySet<MapElementState> = new Set([
  "available",
  "in-progress",
]);

/**
 * The place to go next: the first location, in content order, that is
 * `available` or `in-progress`. `null` when there is none, such as while
 * progress is loading or failed, or once everything is completed.
 */
export function pickNextPlace<Location extends { state: MapElementState }>(
  locations: readonly Location[],
): Location | null {
  return locations.find(({ state }) => NEXT_PLACE_STATES.has(state)) ?? null;
}
