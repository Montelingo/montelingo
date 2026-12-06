import type { Chapter, ChapterState, LocationDetail } from "@/features/map";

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
  /** When its screen was last opened online. */
  opened_at: number;
  /** By player id. */
  states: Readonly<Record<string, readonly ChapterState[]>>;
};

/** What the place's screen knows when it opens. */
export type OpenedPlace = {
  location: LocationDetail;
  /** The active player's chapter states; `null` when progress failed. */
  states: readonly ChapterState[] | null;
};

/** A place's screen as it opened: each chapter with its state, or `null`. */
export type PlaceScreen = Omit<LocationDetail, "chapters"> & {
  chapters: readonly (Chapter & { chapterState: ChapterState | null })[];
};

/** What the pack keeps of a place's screen. */
export function toOpenedPlace(screen: PlaceScreen): OpenedPlace {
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
  return { v: 1, location: place.location, opened_at: now, states };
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
