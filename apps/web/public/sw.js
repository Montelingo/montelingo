// @ts-check
// The service worker (#215, ADR 0010): caches the app shell, so an installed
// app opens fast and, without a network, shows /play/offline instead of the
// browser's error page. Plain JavaScript, checked by tsc (tsconfig.sw.json)
// and tested in sw.test.ts. It caches nothing personal: no page rendered on
// the server, no API response, nothing that is not a same-origin GET. Word
// images go in a cache of their own (#216), which sign-out deletes.
//
// Updates: the page registers it as /sw.js?v=<deploy>, so every deploy is a
// new worker. It installs in the background and waits until every window of
// the old one is closed (no skipWaiting), so the next launch runs it and a
// child never sees the app change mid-game.

/** @type {ServiceWorkerGlobalScope} */
const sw = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));

// features/offline/model/caches.ts names the same prefix, for sign-out.
const SHELL_CACHE_PREFIX = "montelingo-shell-";
const VERSION = new URL(sw.location.href).searchParams.get("v") ?? "unversioned";
const SHELL_CACHE = `${SHELL_CACHE_PREFIX}${VERSION}`;
// features/offline/model/offline-pack.ts names it too. Not versioned: each
// image's URL carries its file's hash (#205), so it stays valid across deploys.
const WORD_IMAGES_CACHE = "montelingo-words";
const WORD_IMAGES_PREFIX = "/media/words/";

const OFFLINE_PATH = "/play/offline";
const PLAY_PATH = "/play";

// Fetched at install, so they are there the first time the network is not.
const PRECACHE_PATHS = [
  OFFLINE_PATH,
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
];

// The shell's files. /_next/static is hashed; the rest is cached per deploy.
const SHELL_PATH_PREFIXES = ["/_next/static/", "/icons/"];
const SHELL_PATHS = [
  "/manifest.webmanifest",
  "/icon.png",
  "/apple-icon.png",
  "/favicon.ico",
];

/**
 * What the worker does with a request:
 * - `"shell"`: cache first, then the network, storing what it fetched;
 * - `"image"`: the same, for a word image, in the word images' cache;
 * - `"page"`: the network only, and `/play/offline` when it is unreachable;
 * - `"network"`: left to the browser, never cached.
 *
 * @param {{ method: string; url: string; mode: string }} request
 * @param {string} origin The worker's own origin.
 * @returns {"shell" | "image" | "page" | "network"}
 */
function strategyFor(request, origin) {
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== origin) {
    return "network";
  }
  const path = url.pathname;
  if (request.mode === "navigate") {
    // Every page under /play is rendered for one player, so none is cached;
    // the static offline page stands in for them. Outside /play (sign-in,
    // sign-up, reset password, account, policy) a page is never touched.
    return path === PLAY_PATH || path.startsWith(`${PLAY_PATH}/`)
      ? "page"
      : "network";
  }
  if (
    SHELL_PATHS.includes(path) ||
    SHELL_PATH_PREFIXES.some((prefix) => path.startsWith(prefix))
  ) {
    return "shell";
  }
  // Only a hashed URL: one without a hash could change under the cache. Not
  // a recording (#397): <audio> asks for byte ranges, which a whole cached
  // response does not answer (Safari refuses one), so it stays online.
  if (
    path.startsWith(WORD_IMAGES_PREFIX) &&
    !path.endsWith(".mp3") &&
    url.searchParams.has("v")
  ) {
    return "image";
  }
  // /api/* (personal data), RSC requests, and everything else.
  return "network";
}

/**
 * Whether a response may go into the shell cache: a whole, same-origin `200`
 * that was not redirected (such as to sign-in) and allows storing.
 *
 * @param {Response} response
 */
function isCacheable(response) {
  const cacheControl = response.headers.get("Cache-Control") ?? "";
  return (
    response.status === 200 &&
    response.type === "basic" &&
    !response.redirected &&
    !/no-store|private/i.test(cacheControl)
  );
}

/** @param {string} path */
async function precache(path) {
  const response = await fetch(path, { cache: "reload" });
  if (!isCacheable(response)) {
    throw new Error(`Cannot precache ${path} (${response.status})`);
  }
  await (await caches.open(SHELL_CACHE)).put(path, response.clone());
  return response;
}

// The offline page's own scripts, styles and fonts, which it names in its HTML.
/** @param {string} html */
function staticAssetsIn(html) {
  return [...new Set(html.match(/\/_next\/static\/[^"'\\\s)]+/g) ?? [])];
}

sw.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const [offlinePage] = await Promise.all(PRECACHE_PATHS.map(precache));
      const assets = staticAssetsIn(await (offlinePage?.text() ?? ""));
      // Best effort: a missing one is fetched, and cached, on first use.
      await Promise.allSettled(assets.map(precache));
    })(),
  );
});

sw.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter(
            (name) =>
              name.startsWith(SHELL_CACHE_PREFIX) && name !== SHELL_CACHE,
          )
          .map((name) => caches.delete(name)),
      );
      await sw.clients.claim();
    })(),
  );
});

/**
 * Cache first. Without a network, a file it never cached fails, as it would
 * without the worker, so a word's picture shows its placeholder.
 *
 * @param {Request} request
 * @param {string} cacheName
 */
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached !== undefined) {
    return cached;
  }
  const response = await fetch(request);
  if (isCacheable(response)) {
    await cache.put(request, response.clone());
  }
  return response;
}

/** @param {Request} request */
async function pageOrOffline(request) {
  try {
    return await fetch(request);
  } catch (error) {
    const offline = await (await caches.open(SHELL_CACHE)).match(OFFLINE_PATH);
    if (offline === undefined) {
      throw error;
    }
    return offline;
  }
}

sw.addEventListener("fetch", (event) => {
  const strategy = strategyFor(event.request, sw.location.origin);
  if (strategy === "shell") {
    event.respondWith(cacheFirst(event.request, SHELL_CACHE));
  } else if (strategy === "image") {
    event.respondWith(cacheFirst(event.request, WORD_IMAGES_CACHE));
  } else if (strategy === "page") {
    event.respondWith(pageOrOffline(event.request));
  }
});
