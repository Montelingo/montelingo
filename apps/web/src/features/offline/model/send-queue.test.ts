import { ApiNetworkError } from "@app/api-client";
import { describe, expect, it, vi } from "vitest";

import type { StoredResult } from "./offline-store";
import type { QueuedResult } from "./queued-result";
import { sendQueue } from "./send-queue";
import {
  ACCOUNT,
  apiError,
  LUKA,
  OTHER_ACCOUNT,
  queued,
} from "./test-fixtures";

type Answer = Error | null;

/**
 * A queue in memory, and a server answering each result in turn with
 * `answers` (null for 200), or 200 once they run out.
 */
function setUp(
  results: QueuedResult[],
  answers: Answer[] = [],
  user: string | null | Error = ACCOUNT,
) {
  const queue: StoredResult[] = results.map((result, key) => ({ key, result }));
  const sent: QueuedResult[] = [];
  const warn = vi.fn();
  const deps = {
    readQueue: () => Promise.resolve([...queue]),
    remove: (key: IDBValidKey) => {
      queue.splice(
        queue.findIndex((item) => item.key === key),
        1,
      );
      return Promise.resolve();
    },
    currentUserId: () =>
      user instanceof Error ? Promise.reject(user) : Promise.resolve(user),
    send: (result: QueuedResult) => {
      sent.push(result);
      const answer = answers.shift() ?? null;
      return answer === null ? Promise.resolve() : Promise.reject(answer);
    },
    warn,
  };
  const left = () => queue.map(({ result }) => result);
  return { deps, sent, left, warn };
}

describe("sendQueue", () => {
  it("sends one at a time, oldest first, so a lesson goes before its games", async () => {
    const results = [
      queued("kotor-1"),
      queued("kotor-1", "memory"),
      queued("kotor-1", "match"),
    ];
    const { deps, sent, left } = setUp(results);

    expect(await sendQueue(deps)).toEqual({ sent: 3, stopped: null });
    expect(sent).toEqual(results);
    expect(left()).toEqual([]);
  });

  it("asks nothing of the server when the queue is empty", async () => {
    const { deps } = setUp([]);
    const currentUserId = vi.spyOn(deps, "currentUserId");

    expect(await sendQueue(deps)).toEqual({ sent: 0, stopped: null });
    expect(currentUserId).not.toHaveBeenCalled();
  });

  it.each([
    [409, "chapter_locked"],
    [409, "game_locked"],
    [404, "content_not_found"],
  ])(
    "drops a result the server answers %i %s, and goes on",
    async (status, code) => {
      const results = [queued("kotor-1", "memory"), queued("kotor-2")];
      const { deps, left } = setUp(results, [apiError(status, code)]);

      expect(await sendQueue(deps)).toEqual({ sent: 1, stopped: null });
      expect(left()).toEqual([]);
    },
  );

  it("drops a 422 with a warning that names no ids", async () => {
    const { deps, left, warn } = setUp(
      [queued("kotor-1")],
      [apiError(422, "validation_error")],
    );

    await sendQueue(deps);

    expect(left()).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).not.toMatch(/[0-9a-f]{8}-/);
  });

  it("keeps a player's results while they are not active, and sends the others", async () => {
    const miaLesson = queued("kotor-1");
    const miaGame = queued("kotor-1", "memory");
    const luka = queued("budva-1", null, { player_id: LUKA });
    const { deps, sent, left } = setUp(
      [miaLesson, luka, miaGame],
      [apiError(409, "player_not_active")],
    );

    expect(await sendQueue(deps)).toEqual({ sent: 1, stopped: null });
    // Mia's game is not even tried: her lesson must go first.
    expect(sent).toEqual([miaLesson, luka]);
    expect(left()).toEqual([miaLesson, miaGame]);
  });

  it("keeps everything and stops on 401, for the same account to sign in again", async () => {
    const results = [queued("kotor-1"), queued("kotor-1", "memory")];
    const { deps, sent, left } = setUp(results, [
      apiError(401, "authentication_error"),
    ]);

    expect(await sendQueue(deps)).toEqual({ sent: 0, stopped: "signed-out" });
    expect(sent).toHaveLength(1);
    expect(left()).toEqual(results);
  });

  it.each([
    ["no network", new ApiNetworkError({ cause: new TypeError("offline") })],
    ["403 (the Origin check)", apiError(403, "authorization_error")],
    ["500", apiError(500, "internal_server_error")],
    ["503", apiError(503, "service_unavailable")],
    ["429", apiError(429, "rate_limited")],
    ["a 409 it does not know", apiError(409, "conflict")],
  ])("keeps it and the rest, and stops, on %s", async (_, error) => {
    const results = [queued("kotor-1"), queued("kotor-1", "memory")];
    const { deps, left } = setUp(
      [queued("budva-1"), ...results],
      [null, error],
    );

    expect(await sendQueue(deps)).toEqual({ sent: 1, stopped: "unavailable" });
    expect(left()).toEqual(results);
  });

  it("never sends another account's results with this session", async () => {
    const theirs = queued("kotor-1", null, { user_id: OTHER_ACCOUNT });
    const ours = queued("budva-1");
    const { deps, sent, left } = setUp([theirs, ours]);

    expect(await sendQueue(deps)).toEqual({ sent: 1, stopped: null });
    expect(sent).toEqual([ours]);
    expect(left()).toEqual([theirs]);
  });

  it("sends nothing once the session has ended", async () => {
    const results = [queued("kotor-1")];
    const { deps, sent } = setUp(results, [], null);

    expect(await sendQueue(deps)).toEqual({ sent: 0, stopped: "signed-out" });
    expect(sent).toEqual([]);
  });

  it("sends nothing when it cannot tell whose session it is", async () => {
    const { deps, sent } = setUp(
      [queued("kotor-1")],
      [],
      new ApiNetworkError({ cause: new TypeError("offline") }),
    );

    expect(await sendQueue(deps)).toEqual({ sent: 0, stopped: "unavailable" });
    expect(sent).toEqual([]);
  });
});
