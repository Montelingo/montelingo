import { type QueuedResult, queuedResultSchema } from "./queued-result";

// The device's offline data in IndexedDB (ADR 0010): the queue of results
// made offline, and the account they belong to. Only this module reads or
// writes the database. #216 adds the places' offline packs to it.

const DB_NAME = "montelingo-offline";
const DB_VERSION = 1;
const QUEUE = "queue";
const META = "meta";
const OWNER = "owner";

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
  request.onupgradeneeded = () => {
    const db = request.result;
    // Keys count up, so the queue reads back in the order it was made.
    db.createObjectStore(QUEUE, { autoIncrement: true });
    db.createObjectStore(META);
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
    const tx = db.transaction([QUEUE, META], mode);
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
    ]);
    if (owner !== null) {
      await done(tx.objectStore(META).put(owner, OWNER));
    }
  });
}

/** Names `owner` as the data's account, keeping the data. */
export function writeOwner(owner: string): Promise<void> {
  return inTransaction("readwrite", async (tx) => {
    await done(tx.objectStore(META).put(owner, OWNER));
  });
}
