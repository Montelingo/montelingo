import type {
  Chapter,
  ChapterState,
  GameId,
  LocationDetail,
} from "@/features/map";

// A place's offline pack (ADR 0010): what a child needs to play it without a
// network, stored when its screen opens online. Its content is the same for
// every account; `states` is each player's last known chapter states, the
// only personal data in it (no name, no counts).

/** The Cache Storage cache of word images. Not versioned: the URLs are. */
export const WORD_IMAGES_CACHE = "montelingo-words";

export type OfflinePack = {
  v: 1;
  /** The place, with its chapters and their words. */
  location: LocationDetail;
  /**
   * Its region's name, for the place's screen offline. Packs stored before
   * #380 have none, and show the region's id until the place opens again.
   */
  region_name?: string;
  /** When its screen was last opened online. */
  opened_at: number;
  /** By player id. */
  states: Readonly<Record<string, readonly ChapterState[]>>;
};

/** What the place's screen knows when it opens. */
export type OpenedPlace = {
  location: LocationDetail;
  regionName: string;
  /** The active player's chapter states; `null` when progress failed. */
  states: readonly ChapterState[] | null;
};

/** A place's screen as it opened: each chapter with its state, or `null`. */
export type PlaceScreen = Omit<LocationDetail, "chapters"> & {
  chapters: readonly (Chapter & { chapterState: ChapterState | null })[];
};

/** What the pack keeps of a place's screen. */
export function toOpenedPlace(
  screen: PlaceScreen,
  regionName: string,
): OpenedPlace {
  const chapters = screen.chapters.map(({ id, title, position, words }) => ({
    id,
    title,
    position,
    words,
  }));
  const states = screen.chapters.map(({ chapterState }) => chapterState);
  return {
    location: {
      id: screen.id,
      name: screen.name,
      regionId: screen.regionId,
      chapters,
    },
    regionName,
    states: states.every((state) => state !== null) ? states : null,
  };
}

/**
 * The pack for `place`, opened now by `playerId`: the newest content, with
 * this player's states replaced and every other player's kept. When progress
 * failed, or the player is not known, the states it had are kept as they were.
 */
export function toOfflinePack(
  place: OpenedPlace,
  playerId: string | null,
  previous: OfflinePack | null,
  now: number,
): OfflinePack {
  const states = { ...(previous?.states ?? {}) };
  if (playerId !== null && place.states !== null) {
    states[playerId] = place.states;
  }
  return {
    v: 1,
    location: place.location,
    region_name: place.regionName,
    opened_at: now,
    states,
  };
}

/** Every word image a place needs: both files of each word that has one. */
export function packImageUrls(location: LocationDetail): string[] {
  const urls = location.chapters.flatMap((chapter) =>
    chapter.words.flatMap((word) => [word.imageUrl, word.imageUrl512]),
  );
  return [...new Set(urls.filter((url) => url !== null))];
}

/**
 * The cached images (absolute URLs) that no pack needs any more, such as a
 * word's old file after it was redrawn (its URL changed), to delete.
 */
export function unusedImageUrls(
  cachedUrls: readonly string[],
  packs: readonly OfflinePack[],
  origin: string,
): string[] {
  // The cache keeps absolute URLs; the API sends paths.
  const needed = new Set(
    packs
      .flatMap((pack) => packImageUrls(pack.location))
      .map((url) => new URL(url, origin).href),
  );
  return cachedUrls.filter((url) => !needed.has(url));
}

/** A lesson or game finished offline, in a chapter. */
export type FinishedActivity = { chapter: string } & (
  | { kind: "lesson" }
  | { kind: "game"; game: GameId }
);

/**
 * A player's chapter states after `finished`, played offline: the lesson
 * `done`, or the game `completed`. It never opens anything: a game the
 * server has not opened stays `locked`, and a lesson done offline opens no
 * game until the server records it (ADR 0010).
 */
export function withFinishedOffline(
  states: readonly ChapterState[],
  finished: FinishedActivity,
): ChapterState[] {
  return states.map((state) => {
    if (state.id !== finished.chapter) {
      return state;
    }
    if (finished.kind === "lesson") {
      return { ...state, lesson: "done" };
    }
    return {
      ...state,
      games: state.games.map((game) =>
        game.id === finished.game && game.state === "available"
          ? { ...game, state: "completed" }
          : game,
      ),
    };
  });
}

/**
 * The pack with the server's answer for one chapter (a queued result's
 * `ChapterResult`) as `playerId`'s state, or `null` when the pack does not
 * hold that chapter for that player.
 */
export function withServerState(
  pack: OfflinePack,
  playerId: string,
  state: ChapterState,
): OfflinePack | null {
  const states = pack.states[playerId];
  if (states === undefined || !states.some(({ id }) => id === state.id)) {
    return null;
  }
  return {
    ...pack,
    states: {
      ...pack.states,
      [playerId]: states.map((old) => (old.id === state.id ? state : old)),
    },
  };
}
