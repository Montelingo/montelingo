import type { Schemas } from "@app/api-client";
import { z } from "zod";

// A chapter result made offline, waiting in the device's queue (ADR 0010).
// It names the account and the player who made it, so it is only ever sent
// for them. A version that changes its shape bumps `v` and reads every older
// one.

export type ChapterGameId = Schemas["GameState"]["id"];

const UUID = z.string().uuid();
const SLUG = z.string().regex(/^[a-z][a-z0-9-]*$/);

export const queuedResultSchema = z.discriminatedUnion("kind", [
  z.object({
    v: z.literal(1),
    id: UUID,
    kind: z.literal("lesson"),
    chapter: SLUG,
    game: z.null(),
    user_id: UUID,
    player_id: UUID,
    created_at: z.number(),
  }),
  z.object({
    v: z.literal(1),
    id: UUID,
    kind: z.literal("game"),
    chapter: SLUG,
    game: z.enum(["memory", "match"]),
    user_id: UUID,
    player_id: UUID,
    created_at: z.number(),
  }),
]);

export type QueuedResult = z.infer<typeof queuedResultSchema>;

/** What a screen finished offline, for whom. */
export type FinishedOffline = {
  userId: string;
  playerId: string;
  chapter: string;
} & ({ kind: "lesson" } | { kind: "game"; game: ChapterGameId });

/** A new queue record for `finished`, made now. */
export function toQueuedResult(
  finished: FinishedOffline,
  now: number = Date.now(),
): QueuedResult {
  const common = {
    v: 1 as const,
    id: crypto.randomUUID(),
    chapter: finished.chapter,
    user_id: finished.userId,
    player_id: finished.playerId,
    created_at: now,
  };
  return finished.kind === "lesson"
    ? { ...common, kind: "lesson", game: null }
    : { ...common, kind: "game", game: finished.game };
}
