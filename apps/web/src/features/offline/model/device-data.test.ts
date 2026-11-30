import "fake-indexeddb/auto";

import { ApiNetworkError } from "@app/api-client";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  claimDevice,
  clearDeviceData,
  countQueued,
  queueResult,
  requestQueueSend,
  resetQueueSchedule,
  RETRY_AFTER_MS,
  sendQueueThenClear,
} from "./device-data";
import { addQueued, readOwner, readQueue, writeOwner } from "./offline-store";
import { SHELL_CACHE_PREFIX } from "./service-worker";
import { ACCOUNT, MIA, OTHER_ACCOUNT, queued } from "./test-fixtures";

const api = vi.hoisted(() => ({
  currentUserId: vi.fn<() => Promise<string | null>>(),
  sendQueuedResult: vi.fn<() => Promise<void>>(),
}));

vi.mock("../api/offline-browser-api", () => api);

const SHELL = `${SHELL_CACHE_PREFIX}v1`;
let cacheNames: string[];

function offline() {
  return new ApiNetworkError({ cause: new TypeError("offline") });
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  cacheNames = [SHELL, "montelingo-words"];
  vi.stubGlobal("caches", {
    keys: () => Promise.resolve([...cacheNames]),
    delete: (name: string) => {
      cacheNames = cacheNames.filter((cache) => cache !== name);
      return Promise.resolve(true);
    },
  });
  api.currentUserId.mockResolvedValue(ACCOUNT);
  api.sendQueuedResult.mockReset().mockResolvedValue(undefined);
  resetQueueSchedule();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("claimDevice", () => {
  it("deletes another account's queue and word images before this one uses the device", async () => {
    await writeOwner(OTHER_ACCOUNT);
    await addQueued(queued("kotor-1", null, { user_id: OTHER_ACCOUNT }));

    await claimDevice(ACCOUNT);

    expect(await readOwner()).toBe(ACCOUNT);
    expect(await readQueue()).toEqual([]);
    expect(cacheNames).toEqual([SHELL]);
  });

  it("keeps the same account's queue", async () => {
    await writeOwner(ACCOUNT);
    await addQueued(queued("kotor-1"));

    await claimDevice(ACCOUNT);

    expect(await countQueued()).toBe(1);
    expect(cacheNames).toContain("montelingo-words");
  });
});

describe("queueResult", () => {
  it("queues a finished lesson for its account and player", async () => {
    await queueResult({
      kind: "lesson",
      chapter: "kotor-1",
      userId: ACCOUNT,
      playerId: MIA,
    });

    const [stored] = await readQueue();
    expect(stored?.result).toMatchObject({
      v: 1,
      kind: "lesson",
      chapter: "kotor-1",
      game: null,
      user_id: ACCOUNT,
      player_id: MIA,
    });
  });
});

describe("sign-out and account deletion", () => {
  it("sends the queue, then deletes everything, at sign-out", async () => {
    await writeOwner(ACCOUNT);
    await addQueued(queued("kotor-1"));

    await sendQueueThenClear();

    expect(api.sendQueuedResult).toHaveBeenCalledTimes(1);
    expect(await readOwner()).toBeNull();
    expect(cacheNames).toEqual([SHELL]);
  });

  it("loses a result it could not send at sign-out", async () => {
    await addQueued(queued("kotor-1"));
    api.sendQueuedResult.mockRejectedValue(offline());

    await sendQueueThenClear();

    expect(await countQueued()).toBe(0);
  });

  it("deletes everything without sending, after the account is deleted", async () => {
    await addQueued(queued("kotor-1"));

    await clearDeviceData();

    expect(api.sendQueuedResult).not.toHaveBeenCalled();
    expect(await countQueued()).toBe(0);
  });
});

describe("requestQueueSend", () => {
  it("tells the screen when the server took a result", async () => {
    await addQueued(queued("kotor-1"));
    const onSent = vi.fn();

    requestQueueSend(onSent);

    await vi.waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
    expect(await countQueued()).toBe(0);
  });

  it("does not tell the screen when nothing was sent", async () => {
    const onSent = vi.fn();

    requestQueueSend(onSent);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(onSent).not.toHaveBeenCalled();
  });

  it("tries at most once a minute after a failure", async () => {
    await addQueued(queued("kotor-1"));
    api.sendQueuedResult.mockRejectedValueOnce(offline());
    const onSent = vi.fn();
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    requestQueueSend(onSent);
    await vi.waitFor(() =>
      expect(api.sendQueuedResult).toHaveBeenCalledTimes(1),
    );
    // Lets the failed try finish, which starts the minute.
    await vi.advanceTimersByTimeAsync(0);

    // The network is back at once, but the next try waits for the minute.
    requestQueueSend(onSent);
    requestQueueSend(onSent);
    await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS - 1_000);
    expect(api.sendQueuedResult).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1_000);
    await vi.waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
    expect(api.sendQueuedResult).toHaveBeenCalledTimes(2);
  });
});
