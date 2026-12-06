import "fake-indexeddb/auto";

import { ApiNetworkError } from "@app/api-client";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChapterState } from "@/features/map";

import {
  claimDevice,
  clearDeviceData,
  countQueued,
  dropRemovedPlaces,
  keepPlaceOffline,
  queueResult,
  readOfflinePlay,
  rememberActivePlayer,
  requestQueueSend,
  resetQueueSchedule,
  RETRY_AFTER_MS,
  sendQueueThenClear,
} from "./device-data";
import { toOfflinePack } from "./offline-pack";
import {
  addQueued,
  readActivePlayer,
  readOwner,
  readPack,
  readPacks,
  readQueue,
  writeOwner,
  writePack,
} from "./offline-store";
import { SHELL_CACHE_PREFIX } from "./service-worker";
import {
  ACCOUNT,
  LUKA,
  MIA,
  OTHER_ACCOUNT,
  place,
  queued,
  word,
} from "./test-fixtures";

const api = vi.hoisted(() => ({
  activePlayerId: vi.fn<() => Promise<string | null>>(),
  currentUserId: vi.fn<() => Promise<string | null>>(),
  sendQueuedResult: vi.fn<() => Promise<ChapterState>>(),
}));

vi.mock("../api/offline-browser-api", () => api);

const SHELL = `${SHELL_CACHE_PREFIX}v1`;

/** Kotor's first chapter with its lesson done, as the server answers it. */
const KOTOR_1_DONE: ChapterState = {
  id: "kotor-1",
  lesson: "done",
  games: [
    { id: "memory", state: "available" },
    { id: "match", state: "available" },
  ],
};
/** The same chapter before its lesson. */
const KOTOR_1_NEW: ChapterState = {
  id: "kotor-1",
  lesson: "todo",
  games: [
    { id: "memory", state: "locked" },
    { id: "match", state: "locked" },
  ],
};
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
  api.activePlayerId.mockResolvedValue(MIA);
  api.sendQueuedResult.mockReset().mockResolvedValue(KOTOR_1_DONE);
  resetQueueSchedule();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Kotor's pack, with one chapter, holding `state` for `playerId`. */
function kotorPack(playerId: string, state: ChapterState) {
  return toOfflinePack(
    { location: place("kotor", []), regionName: "Obala", states: [state] },
    playerId,
    null,
    1,
  );
}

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

  it("marks it in the player's pack, and opens nothing", async () => {
    await writePack(kotorPack(MIA, KOTOR_1_NEW));

    await queueResult({
      kind: "lesson",
      chapter: "kotor-1",
      userId: ACCOUNT,
      playerId: MIA,
    });

    expect((await readPack("kotor"))?.states[MIA]).toEqual([
      { ...KOTOR_1_NEW, lesson: "done" },
    ]);
  });

  it("leaves another player's pack as it was", async () => {
    await writePack(kotorPack(LUKA, KOTOR_1_NEW));

    await queueResult({
      kind: "lesson",
      chapter: "kotor-1",
      userId: ACCOUNT,
      playerId: MIA,
    });

    expect((await readPack("kotor"))?.states).toEqual({
      [LUKA]: [KOTOR_1_NEW],
    });
  });
});

describe("sending the queue", () => {
  it("gives the pack the server's answer for the chapter", async () => {
    await writePack(kotorPack(MIA, KOTOR_1_NEW));
    await addQueued(queued("kotor-1"));
    const onSent = vi.fn();

    requestQueueSend(onSent);

    await vi.waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
    expect((await readPack("kotor"))?.states[MIA]).toEqual([KOTOR_1_DONE]);
  });
});

describe("readOfflinePlay", () => {
  it("has the account, the player and the kept places", async () => {
    await writeOwner(ACCOUNT);
    await rememberActivePlayer(MIA);
    const pack = kotorPack(MIA, KOTOR_1_NEW);
    await writePack(pack);

    expect(await readOfflinePlay()).toEqual({
      userId: ACCOUNT,
      playerId: MIA,
      packs: [pack],
    });
  });

  it("has nothing to play while no player is known", async () => {
    await writeOwner(ACCOUNT);

    expect(await readOfflinePlay()).toBeNull();
  });
});

describe("dropRemovedPlaces", () => {
  it("drops the packs of places no longer in the content", async () => {
    vi.stubGlobal("caches", undefined);
    await writePack(kotorPack(MIA, KOTOR_1_NEW));
    await writePack(
      toOfflinePack(
        { location: place("budva"), regionName: "Obala", states: [] },
        MIA,
        null,
        1,
      ),
    );

    await dropRemovedPlaces(["budva", "ulcinj"]);

    expect((await readPacks()).map(({ location }) => location.id)).toEqual([
      "budva",
    ]);
  });
});

describe("sign-out and account deletion", () => {
  it("sends the queue, then deletes everything, at sign-out", async () => {
    await writeOwner(ACCOUNT);
    await addQueued(queued("kotor-1"));
    await writePack(
      toOfflinePack(
        { location: place("kotor"), regionName: "Obala", states: [] },
        MIA,
        null,
        1,
      ),
    );

    await sendQueueThenClear();

    expect(api.sendQueuedResult).toHaveBeenCalledTimes(1);
    expect(await readOwner()).toBeNull();
    expect(await readPacks()).toEqual([]);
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

describe("keepPlaceOffline", () => {
  const ORIGIN = "https://app.test";
  const KOTOR = place("kotor", [word(1), word(2, false)]);
  let images: Set<string>;
  let fetched: string[];

  beforeEach(() => {
    images = new Set();
    fetched = [];
    vi.stubGlobal("location", { origin: ORIGIN });
    const absolute = (url: string) => new URL(url, ORIGIN).href;
    vi.stubGlobal("caches", {
      open: () =>
        Promise.resolve({
          // Only a request's `url` is read.
          keys: () => Promise.resolve([...images].map((url) => ({ url }))),
          add: (url: string) => {
            fetched.push(url);
            images.add(absolute(url));
            return Promise.resolve();
          },
          delete: (url: string) => Promise.resolve(images.delete(url)),
        }),
    });
  });

  it("stores the place with the active player's states, and caches both files of its pictures", async () => {
    const states = [{ id: "kotor-1", lesson: "done" as const, games: [] }];

    await keepPlaceOffline({ location: KOTOR, regionName: "Obala", states });

    expect(await readPack("kotor")).toMatchObject({
      location: KOTOR,
      states: { [MIA]: states },
    });
    expect(fetched).toEqual([
      "/media/words/0001.webp?v=aa1",
      "/media/words/0001-512.webp?v=bb1",
    ]);
  });

  it("remembers the player as the one who plays offline", async () => {
    await keepPlaceOffline({
      location: KOTOR,
      regionName: "Obala",
      states: [],
    });

    expect(await readActivePlayer()).toBe(MIA);
  });

  it("keeps another player's states for the same place", async () => {
    await keepPlaceOffline({
      location: KOTOR,
      regionName: "Obala",
      states: [],
    });
    api.activePlayerId.mockResolvedValue(LUKA);

    await keepPlaceOffline({
      location: KOTOR,
      regionName: "Obala",
      states: [],
    });

    expect(Object.keys((await readPack("kotor"))?.states ?? {})).toEqual([
      MIA,
      LUKA,
    ]);
  });

  it("fetches no picture it has, and deletes those no place needs", async () => {
    images.add(`${ORIGIN}/media/words/0001.webp?v=aa1`);
    images.add(`${ORIGIN}/media/words/0001.webp?v=redrawn`);

    await keepPlaceOffline({
      location: KOTOR,
      regionName: "Obala",
      states: null,
    });

    expect(fetched).toEqual(["/media/words/0001-512.webp?v=bb1"]);
    expect([...images].sort()).toEqual([
      `${ORIGIN}/media/words/0001-512.webp?v=bb1`,
      `${ORIGIN}/media/words/0001.webp?v=aa1`,
    ]);
  });

  it("asks the browser to keep the device's data, until it does", async () => {
    let persisted = false;
    const persist = vi.fn(() => {
      persisted = true;
      return Promise.resolve(true);
    });
    const storage = { persisted: () => Promise.resolve(persisted), persist };
    vi.stubGlobal("navigator", { storage });

    await keepPlaceOffline({
      location: KOTOR,
      regionName: "Obala",
      states: null,
    });
    await keepPlaceOffline({
      location: KOTOR,
      regionName: "Obala",
      states: null,
    });

    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("never throws when the browser refuses its storage", async () => {
    vi.stubGlobal("caches", {
      open: () => Promise.reject(new DOMException("denied")),
    });

    await expect(
      keepPlaceOffline({ location: KOTOR, regionName: "Obala", states: null }),
    ).resolves.toBeUndefined();
  });
});
