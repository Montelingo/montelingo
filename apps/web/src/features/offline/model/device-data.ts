import {
  activePlayerId,
  currentUserId,
  sendQueuedResult,
} from "../api/offline-browser-api";
import {
  type OpenedPlace,
  packImageUrls,
  toOfflinePack,
  unusedImageUrls,
  WORD_IMAGES_CACHE,
} from "./offline-pack";
import {
  addQueued,
  readOwner,
  readPack,
  readPacks,
  readQueue,
  removeQueued,
  resetStore,
  writePack,
} from "./offline-store";
import { type FinishedOffline, toQueuedResult } from "./queued-result";
import { sendQueue, type SendOutcome } from "./send-queue";
import { clearAccountCaches } from "./service-worker";

// The device's offline data over its life (ADR 0010): whose it is, when the
// queue is sent, and when it is all deleted. Nothing of one account may reach
// another. None of these throws: storage the browser refuses holds nothing.

/** After a failed try (no network, 403, 5xx), the next waits this long. */
export const RETRY_AFTER_MS = 60_000;

const NOTHING_SENT: SendOutcome = { sent: 0, stopped: null };

let inFlight: Promise<SendOutcome> | null = null;
let notBefore = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function hasStorage(): boolean {
  return typeof indexedDB !== "undefined";
}

/**
 * Sends the queue now, whatever the last try did: sign-out and switching
 * player call it, so the results go out first. One send at a time: a call
 * while one runs shares it.
 */
export function sendQueueNow(): Promise<SendOutcome> {
  if (!hasStorage()) {
    return Promise.resolve(NOTHING_SENT);
  }
  inFlight ??= sendQueue({
    readQueue,
    remove: removeQueued,
    currentUserId,
    send: sendQueuedResult,
    warn: (message) => console.warn(message),
  })
    .catch((): SendOutcome => ({ sent: 0, stopped: "unavailable" }))
    .then((outcome) => {
      notBefore =
        outcome.stopped === "unavailable" ? Date.now() + RETRY_AFTER_MS : 0;
      return outcome;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/**
 * Sends the queue on a trigger (a load, `online`, the app back in front), at
 * most once a minute after a failed try: a trigger within that minute sends
 * once it is up. `onSent` runs when the server took any result.
 */
export function requestQueueSend(onSent: () => void): void {
  const wait = notBefore - Date.now();
  if (wait > 0) {
    retryTimer ??= setTimeout(() => {
      retryTimer = null;
      requestQueueSend(onSent);
    }, wait);
    return;
  }
  void sendQueueNow().then(({ sent }) => {
    if (sent > 0) {
      onSent();
    }
  });
}

/**
 * Makes `userId` the device's offline data's account. Another account's data
 * (its queue and cached word images) is deleted first: at sign-in, before
 * anything is shown, and on each load of the map.
 */
export async function claimDevice(userId: string): Promise<void> {
  if (!hasStorage()) {
    return;
  }
  try {
    if ((await readOwner()) !== userId) {
      await resetStore(userId);
      await clearAccountCaches();
    }
  } catch {
    // Nothing could have been stored either.
  }
}

/**
 * Deletes the device's offline data: the queue, its account and the cached
 * word images. Account deletion calls it, with nothing sent.
 */
export async function clearDeviceData(): Promise<void> {
  if (hasStorage()) {
    try {
      await resetStore(null);
    } catch {
      // Nothing could have been stored either.
    }
  }
  await clearAccountCaches();
}

/** Sign-out: sends the queue, then deletes the device's offline data. */
export async function sendQueueThenClear(): Promise<void> {
  await sendQueueNow();
  await clearDeviceData();
}

/** How many results wait in the queue, not yet saved. */
export async function countQueued(): Promise<number> {
  if (!hasStorage()) {
    return 0;
  }
  try {
    return (await readQueue()).length;
  } catch {
    return 0;
  }
}

/** Queues a lesson or game finished offline (#216's screens call it). */
export async function queueResult(finished: FinishedOffline): Promise<void> {
  await addQueued(toQueuedResult(finished));
}

/**
 * Keeps a place opened online for playing offline (ADR 0010): stores its
 * pack, caches both files of every word image it needs, deletes the images
 * no pack needs any more, and asks the browser to keep it all. A picture that
 * does not cache shows its placeholder offline. Never throws.
 */
export async function keepPlaceOffline(place: OpenedPlace): Promise<void> {
  if (!hasStorage()) {
    return;
  }
  try {
    const [playerId, previous] = await Promise.all([
      activePlayerId(),
      readPack(place.location.id),
    ]);
    await writePack(toOfflinePack(place, playerId, previous, Date.now()));
    await cacheWordImages(packImageUrls(place.location));
    // Asked once: Firefox asks the grown-up each time it is not granted yet.
    if (!(await navigator.storage?.persisted?.())) {
      await navigator.storage?.persist?.();
    }
  } catch {
    // Storage the browser refuses: the place works online only.
  }
}

async function cacheWordImages(urls: readonly string[]): Promise<void> {
  if (typeof caches === "undefined") {
    return;
  }
  const cache = await caches.open(WORD_IMAGES_CACHE);
  const cached = (await cache.keys()).map((request) => request.url);
  const have = new Set(cached);
  // Hashed URLs never go stale, so one that is cached is never fetched again.
  await Promise.allSettled(
    urls
      .filter((url) => !have.has(new URL(url, location.origin).href))
      .map((url) => cache.add(url)),
  );
  const unused = unusedImageUrls(cached, await readPacks(), location.origin);
  await Promise.all(unused.map((url) => cache.delete(url)));
}

/** Forgets the last failure and any pending retry. For tests. */
export function resetQueueSchedule(): void {
  notBefore = 0;
  if (retryTimer !== null) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}
