import { PLAY_PATH } from "@/features/auth/edge";
import {
  type ChapterScreenData,
  type ChapterState,
  type GameId,
  type GameState,
  gamePath,
  lessonPath,
  type LocationScreenData,
  locationPath,
} from "@/features/map";

import type { OfflinePack } from "./offline-pack";

// What /play/offline shows for the URL the child asked for (ADR 0010). The
// service worker serves it for any page under /play the network cannot
// load, and the browser keeps that URL, so the URL says which screen it is.
// Only a place this device kept for the active player plays offline, and
// only as far as the server opened it: the pack's states decide every lock.

/** A place kept on this device, on the offline map. */
export type KeptPlace = { id: string; name: string; href: string };

export type OfflineScreenData =
  | { kind: "map"; places: KeptPlace[] }
  | { kind: "place"; screen: LocationScreenData }
  | { kind: "chapter"; screen: ChapterScreenData }
  | {
      kind: "lesson";
      screen: ChapterScreenData;
      /** The chapter's Memory, where Bravo's "Igraj!" leads, when open. */
      nextHref: string | undefined;
    }
  | {
      kind: "game";
      gameId: GameId;
      screen: ChapterScreenData;
      /** As the pack has it; `null` when it has no state for the chapter. */
      gameState: GameState | null;
      /** Memory's Bravo leads on to Match, when it is open. */
      nextHref: string | undefined;
    }
  /** Anything else: the screen that says it needs the internet (#218). */
  | { kind: "needs-internet" };

const NEEDS_INTERNET: OfflineScreenData = { kind: "needs-internet" };

// A Record, so a new game id fails to compile until it is listed.
const GAME_IDS: Record<GameId, true> = { memory: true, match: true };

function isGameId(segment: string): segment is GameId {
  return Object.hasOwn(GAME_IDS, segment);
}

function isOpen(state: GameState | undefined): boolean {
  return state === "available" || state === "completed";
}

/** The path's segments under /play, decoded, or `null` outside it. */
function playSegments(pathname: string): string[] | null {
  const path = pathname.replace(/\/+$/, "");
  if (path !== PLAY_PATH && !path.startsWith(`${PLAY_PATH}/`)) {
    return null;
  }
  try {
    return path
      .slice(PLAY_PATH.length)
      .split("/")
      .filter((segment) => segment !== "")
      .map(decodeURIComponent);
  } catch {
    return null; // A malformed escape.
  }
}

/**
 * The screen for `pathname`, from the kept places' packs, for `playerId`. A
 * place counts as kept only when its pack has that player's states.
 */
export function offlineScreenFor(
  pathname: string,
  packs: readonly OfflinePack[],
  playerId: string,
): OfflineScreenData {
  const segments = playSegments(pathname);
  if (segments === null) {
    return NEEDS_INTERNET;
  }
  const kept = packs
    .filter((pack) => pack.states[playerId] !== undefined)
    .sort((a, b) => a.location.name.localeCompare(b.location.name, "sr"));
  const [regionId, placeId, chapterId, activity, ...rest] = segments;

  if (regionId === undefined || placeId === undefined) {
    // The map, or a region's part of it: Riječi, Nagrade and Ja are not
    // regions, so no place is kept in them.
    const places = kept
      .filter(
        ({ location }) =>
          regionId === undefined || location.regionId === regionId,
      )
      .map(({ location }) => ({
        id: location.id,
        name: location.name,
        href: locationPath(location.regionId, location.id),
      }));
    return places.length === 0 ? NEEDS_INTERNET : { kind: "map", places };
  }

  const pack = kept.find(
    ({ location }) => location.id === placeId && location.regionId === regionId,
  );
  if (pack === undefined || rest.length > 0) {
    return NEEDS_INTERNET;
  }
  const screen = placeScreen(pack, pack.states[playerId] ?? []);
  if (chapterId === undefined) {
    return { kind: "place", screen };
  }

  const chapter = screen.location.chapters.find(({ id }) => id === chapterId);
  if (chapter === undefined) {
    return NEEDS_INTERNET;
  }
  const { location } = screen;
  const chapterScreen: ChapterScreenData = {
    location: {
      id: location.id,
      name: location.name,
      regionId: location.regionId,
    },
    chapter,
    placeHref: locationPath(location.regionId, location.id),
    lessonHref: lessonPath(location.regionId, location.id, chapter.id),
  };
  const games = chapter.chapterState?.games;
  const stateOf = (gameId: GameId) =>
    games?.find(({ id }) => id === gameId)?.state;
  const hrefIfOpen = (gameId: GameId) =>
    isOpen(stateOf(gameId))
      ? gamePath(location.regionId, location.id, chapter.id, gameId)
      : undefined;

  if (activity === undefined) {
    return { kind: "chapter", screen: chapterScreen };
  }
  if (activity === "lesson") {
    return {
      kind: "lesson",
      screen: chapterScreen,
      nextHref: hrefIfOpen("memory"),
    };
  }
  if (!isGameId(activity) || (games !== undefined && !stateOf(activity))) {
    return NEEDS_INTERNET;
  }
  return {
    kind: "game",
    gameId: activity,
    screen: chapterScreen,
    gameState: stateOf(activity) ?? null,
    nextHref: activity === "memory" ? hrefIfOpen("match") : undefined,
  };
}

// The place's screen as it was last opened online, for the player. The
// place and its region were open then, or it would have no pack.
function placeScreen(
  pack: OfflinePack,
  states: readonly ChapterState[],
): LocationScreenData {
  const { location } = pack;
  const byId = new Map(states.map((state) => [state.id, state]));
  return {
    region: {
      id: location.regionId,
      name: pack.region_name ?? location.regionId,
      state: "available",
    },
    location: {
      ...location,
      state: "available",
      chapters: location.chapters.map((chapter) => ({
        ...chapter,
        chapterState: byId.get(chapter.id) ?? null,
      })),
    },
  };
}
