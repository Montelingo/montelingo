import { ApiClientError } from "@app/api-client";

import type { QueuedResult } from "./queued-result";
import type { StoredResult } from "./offline-store";

// Sends the queue (ADR 0010): one result at a time, oldest first, so a
// chapter's lesson always reaches the server before the games behind it.
// Each answer decides what happens to the result, by the error's `code`,
// never its status alone: a `409` means three different things here.

/** What sending needs, passed in so it is tested without a browser. */
export type SendQueueDeps = {
  readQueue: () => Promise<StoredResult[]>;
  remove: (key: IDBValidKey) => Promise<void>;
  /** The signed-in account's id, or `null` once the session has ended. */
  currentUserId: () => Promise<string | null>;
  send: (result: QueuedResult) => Promise<void>;
  /** Told about a `422`, without the result's ids. */
  warn?: (message: string) => void;
};

/**
 * How it went: how many results the server took (`sent`), and why it
 * stopped early, if it did: `signed-out` (a `401`: they wait for the same
 * account to sign in) or `unavailable` (no network, `403`, `5xx`: they wait
 * for the next try).
 */
export type SendOutcome = {
  sent: number;
  stopped: "signed-out" | "unavailable" | null;
};

type Answer =
  | "sent"
  | "drop"
  | "invalid"
  | "skip-player"
  | "signed-out"
  | "unavailable";

function answerTo(error: unknown): Answer {
  if (!(error instanceof ApiClientError)) {
    return "unavailable"; // The network, or a response that could not be read.
  }
  const { code } = error.error.error;
  if (error.status === 401) {
    return "signed-out";
  }
  if (error.status === 409 && code === "player_not_active") {
    return "skip-player";
  }
  // The server will never record these: a locked place or game, or content
  // that changed under the result. The pack takes the server's state later.
  if (
    (error.status === 409 &&
      (code === "chapter_locked" || code === "game_locked")) ||
    (error.status === 404 && code === "content_not_found")
  ) {
    return "drop";
  }
  if (error.status === 422) {
    return "invalid"; // A client bug: retrying cannot fix it.
  }
  return "unavailable"; // 403 (the Origin check), 429, 5xx and the rest.
}

export async function sendQueue(deps: SendQueueDeps): Promise<SendOutcome> {
  const queue = await deps.readQueue();
  if (queue.length === 0) {
    return { sent: 0, stopped: null };
  }

  let userId: string | null;
  try {
    userId = await deps.currentUserId();
  } catch {
    return { sent: 0, stopped: "unavailable" };
  }
  if (userId === null) {
    return { sent: 0, stopped: "signed-out" };
  }

  let sent = 0;
  // Players the server said are not active now: their results wait.
  const waiting = new Set<string>();
  for (const { key, result } of queue) {
    // Another account's results are never sent with this session.
    if (result.user_id !== userId || waiting.has(result.player_id)) {
      continue;
    }
    let answer: Answer;
    try {
      await deps.send(result);
      answer = "sent";
    } catch (error) {
      answer = answerTo(error);
    }
    switch (answer) {
      case "sent":
        sent += 1;
        await deps.remove(key);
        break;
      case "invalid":
        deps.warn?.("A queued result was rejected as invalid (422).");
        await deps.remove(key);
        break;
      case "drop":
        await deps.remove(key);
        break;
      case "skip-player":
        waiting.add(result.player_id);
        break;
      case "signed-out":
      case "unavailable":
        return { sent, stopped: answer };
    }
  }
  return { sent, stopped: null };
}
