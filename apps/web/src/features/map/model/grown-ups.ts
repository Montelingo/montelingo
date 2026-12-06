import {
  type Explorer,
  PLACEHOLDER_EXPLORER,
  type Player,
  type Profile,
  toExplorer,
} from "@/features/profile/edge";

import type { Region, RegionDetail } from "./content";
import {
  joinProgress,
  type ProgressCounts,
  type ProgressResult,
} from "./progress";

// The grown-ups area's progress card (screen 3 of #174): the child's buddy
// and name, a row per region with its completed places, and the counts. The
// server decides every state and count (ADR 0005); this only adds them up.

export type RegionProgress = {
  id: string;
  name: string;
  /** Its `completed` places, or `null` when progress failed. */
  completed: number | null;
  /** All its places. */
  total: number;
};

export type GrownUpsData = {
  /** The child, or the placeholder explorer (see `MeData`). */
  explorer: { name: string | null; avatar: Explorer["avatar"] };
  /** Every region, in content order. */
  regions: RegionProgress[];
  /** The counts, or `null` when progress failed. */
  counts: ProgressCounts | null;
  /** Whether progress or the profile failed, which offers a retry. */
  needsRetry: boolean;
  /**
   * The account's players for the Players card (#183), or `null` when they
   * could not be read: the card is left out, with no retry, as on Ja.
   */
  players: readonly Player[] | null;
};

/**
 * Joins the regions, their places, progress, the profile and the players
 * (each `null` when it failed) for the grown-ups area. A place counts once it
 * is `completed`.
 */
export function toGrownUpsData(
  regions: readonly Region[],
  details: readonly RegionDetail[],
  progress: ProgressResult,
  profile: Profile | null,
  players: readonly Player[] | null,
): GrownUpsData {
  const placesOf = new Map(details.map(({ id, locations }) => [id, locations]));
  const { locations } = joinProgress(
    {
      regions,
      locations: regions.flatMap(({ id }) => placesOf.get(id) ?? []),
    },
    progress,
  );
  const isReady = progress.status === "ready";
  const { name, avatar } =
    (profile === null ? null : toExplorer(profile)) ?? PLACEHOLDER_EXPLORER;
  return {
    explorer: { name, avatar },
    regions: regions.map((region) => {
      const places = locations.filter(({ regionId }) => regionId === region.id);
      return {
        id: region.id,
        name: region.name,
        completed: isReady
          ? places.filter(({ state }) => state === "completed").length
          : null,
        total: places.length,
      };
    }),
    counts: isReady ? progress.progress.counts : null,
    needsRetry: !isReady || profile === null,
    players,
  };
}
