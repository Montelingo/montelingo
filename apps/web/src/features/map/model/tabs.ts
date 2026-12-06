import { PLAY_PATH } from "@/features/auth/edge";

import { MAP_GEOMETRY } from "./map-geometry";
import { ME_PATH, PRIZES_PATH, WORDS_PATH } from "./paths";

/** The bottom nav's tabs, each with its screen. */
export type NavTab = "map" | "words" | "prizes" | "me";

const TAB_PATHS: Readonly<Record<string, NavTab>> = {
  [PLAY_PATH]: "map",
  [WORDS_PATH]: "words",
  [PRIZES_PATH]: "prizes",
  [ME_PATH]: "me",
};

/**
 * The tab whose screen `pathname` is, or `null` for a screen without the
 * bottom nav: the map (/play) and a region's map (/play/<region>) are the
 * Map tab, /play/words, /play/prizes and /play/me their own. Everything under
 * them (a place, a game, practice, the players, the grown-ups area) and an
 * unknown region (its not-found screen) has none.
 */
export function tabFor(pathname: string | null): NavTab | null {
  if (pathname === null) {
    return null;
  }
  const path = pathname.replace(/\/+$/, "") || "/";
  const tab = TAB_PATHS[path];
  if (tab !== undefined) {
    return tab;
  }
  const regionId = path.startsWith(`${PLAY_PATH}/`)
    ? path.slice(PLAY_PATH.length + 1)
    : null;
  return regionId !== null && Object.hasOwn(MAP_GEOMETRY.regions, regionId)
    ? "map"
    : null;
}
