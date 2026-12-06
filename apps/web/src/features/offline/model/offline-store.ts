import type { OfflinePack } from "./offline-pack";
import { type QueuedResult, queuedResultSchema } from "./queued-result";

// The device's offline data in IndexedDB (ADR 0010): the queue of results
// made offline, the places' offline packs, and the account they belong to.
// Only this module reads or writes the database.

const DB_NAME = "montelingo-offline";
// 1: the queue and its account (#217). 2: the packs, by place id (#216).
const DB_VERSION = 2;
const QUEUE = "queue";
const META = "meta";
const PACKS = "packs";
const OWNER = "owner";
// The account's active player when this device last knew it (#380).
const PLAYER = "player";

/** A queued result with its key, which orders the queue oldest first. */
export type StoredResult = { key: IDBValidKey; result: QueuedResult };

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IDB failed"));
  });
}

function open(): Promise<IDBDatabase> {
  const request = indexedDB.open(DB_NAME, DB_VERSION);
  request.onupgradeneeded = (event) => {
    const db = request.result;
    if (event.oldVersion < 1) {
      // Keys count up, so the queue reads back in the order it was made.
      db.createObjectStore(QUEUE, { autoIncrement: true });
      db.createObjectStore(META);
    }
    if (event.oldVersion < 2) {
      db.createObjectStore(PACKS, { keyPath: "location.id" });
    }
  };
  return done(request);
}

/** Runs `work` in one transaction, and waits until it has committed. */
async function inTransaction<T>(
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => Promise<T>,
): Promise<T> {
  const db = await open();
  try {
    const tx = db.transaction([QUEUE, META, PACKS], mode);
    const committed = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () =>
        reject(tx.error ?? new Error("IDB transaction failed"));
    });
    const result = await work(tx);
    await committed;
    return result;
  } finally {
    db.close();
  }
}

/** Adds a result at the end of the queue. */
export function addQueued(result: QueuedResult): Promise<void> {
  return inTransaction("readwrite", async (tx) => {
    await done(tx.objectStore(QUEUE).add(result));
  });
}

/**
 * The queue, oldest first. A record this version cannot read is dropped:
 * it could never be sent.
 */
export function readQueue(): Promise<StoredResult[]> {
  return inTransaction("readwrite", async (tx) => {
    const store = tx.objectStore(QUEUE);
    const [keys, values] = await Promise.all([
      done(store.getAllKeys()),
      done(store.getAll()),
    ]);
    const queue: StoredResult[] = [];
    keys.forEach((key, index) => {
      const parsed = queuedResultSchema.safeParse(values[index]);
      if (parsed.success) {
        queue.push({ key, result: parsed.data });
      } else {
        store.delete(key);
      }
    });
    return queue;
  });
}

export function removeQueued(key: IDBValidKey): Promise<void> {
  return inTransaction("readwrite", async (tx) => {
    await done(tx.objectStore(QUEUE).delete(key));
  });
}

/** The account the device's offline data belongs to, or `null`. */
export function readOwner(): Promise<string | null> {
  return inTransaction("readonly", async (tx) => {
    const owner: unknown = await done(tx.objectStore(META).get(OWNER));
    return typeof owner === "string" ? owner : null;
  });
}

/** Deletes everything, then names `owner` (or nobody) as its account. */
export function resetStore(owner: string | null): Promise<void> {
  return inTransaction("readwrite", async (tx) => {
    await Promise.all([
      done(tx.objectStore(QUEUE).clear()),
      done(tx.objectStore(META).clear()),
      done(tx.objectStore(PACKS).clear()),
    ]);
    if (owner !== null) {
      await done(tx.objectStore(META).put(owner, OWNER));
    }
  });
}

/** The player who plays offline, as this device last knew it, or `null`. */
export function readActivePlayer(): Promise<string | null> {
  return inTransaction("readonly", async (tx) => {
    const player: unknown = await done(tx.objectStore(META).get(PLAYER));
    return typeof player === "string" ? player : null;
  });
}

/** Names `player` as the one who plays offline. */
export function writeActivePlayer(player: string): Promise<void> {
  return inTransaction("readwrite", async (tx) => {
    await done(tx.objectStore(META).put(player, PLAYER));
  });
}

/** Names `owner` as the data's account, keeping the data. */
export function writeOwner(owner: string): Promise<void> {
  return inTransaction("readwrite", async (tx) => {
    await done(tx.objectStore(META).put(owner, OWNER));
  });
}

/** The place's pack, or `null` when it has none. */
export function readPack(locationId: string): Promise<OfflinePack | null> {
  return inTransaction("readonly", async (tx) => {
    const pack: unknown = await done(tx.objectStore(PACKS).get(locationId));
    return isPack(pack) ? pack : null;
  });
}

/** Every place's pack. */
export function readPacks(): Promise<OfflinePack[]> {
  return inTransaction("readonly", async (tx) => {
    const packs: unknown[] = await done(tx.objectStore(PACKS).getAll());
    return packs.filter(isPack);
  });
}

/** Stores a place's pack, in place of the one it had. */
export function writePack(pack: OfflinePack): Promise<void> {
  return inTransaction("readwrite", async (tx) => {
    await done(tx.objectStore(PACKS).put(pack));
  });
}

/** Deletes a place's pack. */
export function deletePack(locationId: string): Promise<void> {
  return inTransaction("readwrite", async (tx) => {
    await done(tx.objectStore(PACKS).delete(locationId));
  });
}

// A pack of another shape (a later version's) is not read: the next time its
// place opens online, a new one replaces it.
function isPack(value: unknown): value is OfflinePack {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { v?: unknown }).v === 1
  );
}
