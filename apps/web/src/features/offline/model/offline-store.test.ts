import "fake-indexeddb/auto";

import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";

import {
  addQueued,
  readOwner,
  readQueue,
  removeQueued,
  resetStore,
  writeOwner,
} from "./offline-store";
import { ACCOUNT, OTHER_ACCOUNT, queued } from "./test-fixtures";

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

    await resetStore(OTHER_ACCOUNT);

    expect(await readOwner()).toBe(OTHER_ACCOUNT);
    expect(await readQueue()).toEqual([]);

    await resetStore(null);
    expect(await readOwner()).toBeNull();
  });
});
