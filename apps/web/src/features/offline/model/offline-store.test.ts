import "fake-indexeddb/auto";

import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";

import { toOfflinePack } from "./offline-pack";
import {
  addQueued,
  readOwner,
  readPack,
  readPacks,
  readQueue,
  removeQueued,
  resetStore,
  writeOwner,
  writePack,
} from "./offline-store";
import {
  ACCOUNT,
  MIA,
  OTHER_ACCOUNT,
  place,
  queued,
  word,
} from "./test-fixtures";

const pack = (id: string, openedAt = 1) =>
  toOfflinePack(
    { location: place(id, [word(1)]), regionName: "Obala", states: [] },
    MIA,
    null,
    openedAt,
  );

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

// A record from a future version, or a damaged one, put in by hand.
async function addRaw(value: unknown): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve) => {
    const request = indexedDB.open("montelingo-offline");
    request.onsuccess = () => resolve(request.result);
  });
  await new Promise((resolve) => {
    const tx = db.transaction("queue", "readwrite");
    tx.objectStore("queue").add(value);
    tx.oncomplete = resolve;
  });
  db.close();
}

describe("the offline store", () => {
  it("reads the queue back in the order it was made", async () => {
    const results = [queued("b"), queued("a"), queued("a", "memory")];
    for (const result of results) {
      await addQueued(result);
    }

    expect((await readQueue()).map(({ result }) => result)).toEqual(results);
  });

  it("removes one result by its key", async () => {
    const [first, second] = [queued("a"), queued("b")];
    await addQueued(first);
    await addQueued(second);

    const [oldest] = await readQueue();
    if (oldest === undefined) {
      throw new Error("The queue is empty");
    }
    await removeQueued(oldest.key);

    expect((await readQueue()).map(({ result }) => result)).toEqual([second]);
  });

  it("drops a record it cannot read", async () => {
    const result = queued("a");
    await addQueued(result);
    await addRaw({ v: 2, id: "x" });

    expect((await readQueue()).map(({ result: read }) => read)).toEqual([
      result,
    ]);
    expect(await readQueue()).toHaveLength(1);
  });

  it("keeps the account the data belongs to, and deletes it all on reset", async () => {
    expect(await readOwner()).toBeNull();
    await writeOwner(ACCOUNT);
    await addQueued(queued("a"));
    await writePack(pack("kotor"));

    await resetStore(OTHER_ACCOUNT);

    expect(await readOwner()).toBe(OTHER_ACCOUNT);
    expect(await readQueue()).toEqual([]);
    expect(await readPacks()).toEqual([]);

    await resetStore(null);
    expect(await readOwner()).toBeNull();
  });
});

describe("the offline packs", () => {
  it("keeps one pack per place, the last one written", async () => {
    await writePack(pack("kotor", 1));
    await writePack(pack("budva", 2));
    await writePack(pack("kotor", 3));

    expect(await readPack("kotor")).toEqual(pack("kotor", 3));
    expect(await readPack("cetinje")).toBeNull();
    expect((await readPacks()).map((p) => p.location.id).sort()).toEqual([
      "budva",
      "kotor",
    ]);
  });

  it("keeps the queue made before the packs came (database version 1)", async () => {
    const result = queued("a");
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open("montelingo-offline", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("queue", { autoIncrement: true });
        request.result.createObjectStore("meta");
      };
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise((resolve) => {
      const tx = db.transaction("queue", "readwrite");
      tx.objectStore("queue").add(result);
      tx.oncomplete = resolve;
    });
    db.close();

    await writePack(pack("kotor"));

    expect((await readQueue()).map(({ result: read }) => read)).toEqual([
      result,
    ]);
    expect(await readPack("kotor")).toEqual(pack("kotor"));
  });
});
