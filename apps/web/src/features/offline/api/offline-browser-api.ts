import { ApiClientError, type Schemas, unwrap } from "@app/api-client";

import type { ChapterState } from "@/features/map";

import { getBrowserApiClient } from "@/lib/browser-api";

import type { QueuedResult } from "../model/queued-result";

// The queue's two calls, from the browser through the same-origin proxy, so
// the Origin check (ADR 0004) and the session cookie work as for any mutation.

/** The signed-in account's id, or `null` when the session has ended (`401`). */
export async function currentUserId(): Promise<string | null> {
  try {
    const user = await unwrap(getBrowserApiClient().GET("/api/v1/auth/me"));
    return user.id;
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

/**
 * The session's active player's id, or `null` when it cannot be read: the
 * place's pack then keeps the states it had.
 */
export async function activePlayerId(): Promise<string | null> {
  try {
    const players = await unwrap(getBrowserApiClient().GET("/api/v1/players"));
    return players.find((player) => player.is_active)?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Records a queued result for the player who made it: with `player_id`, the
 * API refuses it (`409 player_not_active`) unless that player is the
 * session's active one. Resolves to the chapter's state as the server now
 * has it, and rejects on any failure.
 */
export async function sendQueuedResult(
  result: QueuedResult,
): Promise<ChapterState> {
  const client = getBrowserApiClient();
  const query = { player_id: result.player_id };
  const answer =
    result.kind === "lesson"
      ? await unwrap(
          client.POST("/api/v1/chapters/{chapter_id}/lesson", {
            params: { path: { chapter_id: result.chapter }, query },
          }),
        )
      : await unwrap(
          client.POST("/api/v1/chapters/{chapter_id}/games/{game_id}/result", {
            params: {
              path: { chapter_id: result.chapter, game_id: result.game },
              query,
            },
          }),
        );
  return toChapterState(answer);
}

function toChapterState({
  id,
  lesson,
  games,
}: Schemas["ChapterResult"]): ChapterState {
  return { id, lesson, games: games.map(({ id, state }) => ({ id, state })) };
}
