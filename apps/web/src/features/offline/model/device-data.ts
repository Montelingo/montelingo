import {
  activePlayerId,
  currentUserId,
  sendQueuedResult,
} from "../api/offline-browser-api";
import {
  type OfflinePack,
  type OpenedPlace,
  packImageUrls,
  toOfflinePack,
  unusedImageUrls,
  withFinishedOffline,
  withServerState,
  WORD_IMAGES_CACHE,
} from "./offline-pack";
import {
  addQueued,
  deletePack,
  readActivePlayer,
  readOwner,
  readPack,
  readPacks,
  readQueue,
  removeQueued,
  resetStore,
  writeActivePlayer,
  writePack,
} from "./offline-store";
import {
  type FinishedOffline,
  type QueuedResult,
  toQueuedResult,
} from "./queued-result";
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
    send: sendAndKeepState,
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
 * Sends one queued result, then gives its place's pack the chapter's state
 * as the server answered it (ADR 0010). The pack is only a convenience: if
 * it cannot be written, the result still counts as sent.
 */
async function sendAndKeepState(result: QueuedResult): Promise<void> {
  const state = await sendQueuedResult(result);
  try {
    await updatePacks((pack) => withServerState(pack, result.player_id, state));
  } catch {
    // The place takes the server's state when it next opens online.
  }
}

/** Writes each pack `change` changes (to a pack, not `null`). */
async function updatePacks(
  change: (pack: OfflinePack) => OfflinePack | null,
): Promise<void> {
  for (const pack of await readPacks()) {
    const changed = change(pack);
    if (changed !== null) {
      await writePack(changed);
    }
  }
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

/**
 * Queues a lesson or game finished offline (/play/offline calls it), and
 * marks it in its place's pack for the player: the lesson `done`, or the
 * game `completed`. Nothing new opens until the server records it. Rejects
 * when the browser refuses to store it.
 */
export async function queueResult(finished: FinishedOffline): Promise<void> {
  await addQueued(toQueuedResult(finished));
  await updatePacks((pack) => {
    const states = pack.states[finished.playerId];
    if (states?.some(({ id }) => id === finished.chapter) !== true) {
      return null;
    }
    return {
      ...pack,
      states: {
        ...pack.states,
        [finished.playerId]: withFinishedOffline(states, finished),
      },
    };
  });
}

/** What /play/offline plays from: whose data it is, and the kept places. */
export type OfflinePlay = {
  userId: string;
  playerId: string;
  packs: OfflinePack[];
};

/**
 * The device's offline data for /play/offline, or `null` when there is none
 * to play: no account or player is known, or the browser refuses storage.
 */
export async function readOfflinePlay(): Promise<OfflinePlay | null> {
  if (!hasStorage()) {
    return null;
  }
  try {
    const [userId, playerId, packs] = await Promise.all([
      readOwner(),
      readActivePlayer(),
      readPacks(),
    ]);
    return userId === null || playerId === null
      ? null
      : { userId, playerId, packs };
  } catch {
    return null;
  }
}

/**
 * Remembers the account's active player, so the device plays offline as
 * them: when a place opens, and when the child switches player (ADR 0007).
 * Never throws.
 */
export async function rememberActivePlayer(playerId: string): Promise<void> {
  if (!hasStorage()) {
    return;
  }
  try {
    await writeActivePlayer(playerId);
  } catch {
    // Storage the browser refuses holds no pack to play either.
  }
}

/**
 * Drops the pack of every place no longer in the content (`placeIds`, every
 * place there is, read online), and the images only they needed. Never
 * throws.
 */
export async function dropRemovedPlaces(
  placeIds: readonly string[],
): Promise<void> {
  if (!hasStorage()) {
    return;
  }
  try {
    const kept = new Set(placeIds);
    const removed = (await readPacks()).filter(
      ({ location }) => !kept.has(location.id),
    );
    if (removed.length === 0) {
      return;
    }
    await Promise.all(removed.map(({ location }) => deletePack(location.id)));
    await deleteUnusedImages();
  } catch {
    // Kept until the next online load.
  }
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
    if (playerId !== null) {
      await writeActivePlayer(playerId);
    }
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
  await deleteUnusedImages();
}

/** Deletes the cached word images that no pack needs any more. */
async function deleteUnusedImages(): Promise<void> {
  if (typeof caches === "undefined") {
    return;
  }
  const cache = await caches.open(WORD_IMAGES_CACHE);
  const cached = (await cache.keys()).map((request) => request.url);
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
