import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, expect, it, vi } from "vitest";

import { SHELL_CACHE_PREFIX } from "./service-worker";

// Runs the real public/sw.js in a context of its own, with a fake worker
// scope, Cache Storage and network, as the browser would run it.
const SOURCE = readFileSync(
  fileURLToPath(new URL("../../../../public/sw.js", import.meta.url)),
  "utf8",
);
const ORIGIN = "https://app.test";
const SHELL = `${SHELL_CACHE_PREFIX}v2`;

const WORDS = "montelingo-words";

type Strategy = "shell" | "image" | "page" | "network";
type Listener = (event: FakeEvent) => void;
type FakeEvent = {
  request?: Request;
  waitUntil: (promise: Promise<unknown>) => void;
  respondWith: (response: Promise<Response>) => void;
};

/** A same-origin 200, as the network gives the worker. */
function ok(body = "", headers: Record<string, string> = {}): Response {
  const response = new Response(body, { status: 200, headers });
  Object.defineProperty(response, "type", { value: "basic" });
  return response;
}

function loadWorker(network: (url: string) => Promise<Response>) {
  const stores = new Map<string, Map<string, Response>>();
  const key = (input: Request | string) =>
    new URL(typeof input === "string" ? input : input.url, ORIGIN).href;
  const caches = {
    keys: () => Promise.resolve([...stores.keys()]),
    delete: (name: string) => Promise.resolve(stores.delete(name)),
    open: (name: string) => {
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      return Promise.resolve({
        match: (input: Request | string) =>
          Promise.resolve(store.get(key(input))?.clone()),
        put: (input: Request | string, response: Response) => {
          store.set(key(input), response);
          return Promise.resolve();
        },
      });
    },
  };
  const listeners = new Map<string, Listener>();
  const fetch = vi.fn((input: Request | string) => network(key(input)));
  const context = vm.createContext({
    self: {
      location: new URL(`${ORIGIN}/sw.js?v=v2`),
      clients: { claim: () => Promise.resolve() },
      addEventListener: (type: string, listener: Listener) =>
        listeners.set(type, listener),
    },
    caches,
    fetch,
    URL,
    Response,
  });
  vm.runInContext(SOURCE, context);

  async function dispatch(type: string, request?: Request) {
    const pending: Promise<unknown>[] = [];
    let response: Promise<Response> | undefined;
    listeners.get(type)?.({
      request,
      waitUntil: (promise) => pending.push(promise),
      respondWith: (promised) => {
        response = promised;
      },
    });
    await Promise.all(pending);
    return response;
  }

  const strategyFor = (request: object): Strategy =>
    (context.strategyFor as (r: object, origin: string) => Strategy)(
      request,
      ORIGIN,
    );
  return { stores, fetch, dispatch, strategyFor };
}

const get = (path: string, mode = "no-cors") => ({
  method: "GET",
  url: `${ORIGIN}${path}`,
  mode,
});

describe("the service worker's route rules", () => {
  const { strategyFor } = loadWorker(() => Promise.resolve(ok()));

  it.each([
    "/_next/static/chunks/app-1a2b.js",
    "/_next/static/css/3c4d.css",
    "/_next/static/media/fredoka-500.5e6f.woff2",
    "/icons/icon-192.png",
    "/manifest.webmanifest",
    "/icon.png",
    "/apple-icon.png",
  ])("caches the shell file %s, cache first", (path) => {
    expect(strategyFor(get(path))).toBe("shell");
  });

  it.each([
    "/media/words/0011.webp?v=1a2b3c4d",
    "/media/words/0011-512.webp?v=5e6f7a8b",
  ])("caches the word image %s, cache first", (path) => {
    expect(strategyFor(get(path))).toBe("image");
  });

  it.each(["/play", "/play/kotor/old-town", "/play/me/grown-ups"])(
    "loads the page %s from the network, with the offline page as fallback",
    (path) => {
      expect(strategyFor(get(path, "navigate"))).toBe("page");
    },
  );

  it.each([
    // Never cached: the way in, the account and the policy.
    ["/sign-in", "navigate"],
    ["/sign-up", "navigate"],
    ["/forgot-password", "navigate"],
    ["/reset-password?token=secret", "navigate"],
    ["/account", "navigate"],
    ["/privatnost", "navigate"],
    ["/", "navigate"],
    ["/playground", "navigate"],
    // Personal data, and Next.js's own requests for a page.
    ["/api/v1/auth/me", "cors"],
    ["/api/v1/progress", "same-origin"],
    ["/play/kotor?_rsc=1a2b", "cors"],
    // A word image without its hash could change under the cache.
    ["/media/words/0011.webp", "no-cors"],
    // A recording: <audio> asks for byte ranges, which the cache cannot give.
    ["/media/words/0011.mp3?v=1a2b3c4d", "no-cors"],
    ["/_next/image?url=%2Fmaps%2Fmap.png&w=640&q=75", "no-cors"],
  ])("leaves %s (%s) to the network", (path, mode) => {
    expect(strategyFor(get(path, mode))).toBe("network");
  });

  it.each(["POST", "PUT", "DELETE"])("never touches a %s", (method) => {
    expect(strategyFor({ ...get("/_next/static/a.js"), method })).toBe(
      "network",
    );
    expect(strategyFor({ ...get("/play", "navigate"), method })).toBe(
      "network",
    );
  });

  it("never touches another origin", () => {
    expect(
      strategyFor({
        method: "GET",
        url: "https://cdn.test/_next/static/a.js",
        mode: "cors",
      }),
    ).toBe("network");
  });
});

describe("the service worker", () => {
  const OFFLINE_HTML = `<script src="/_next/static/chunks/offline-9z.js"></script>
    <link rel="stylesheet" href="/_next/static/css/app-8y.css">`;

  function network(url: string): Promise<Response> {
    const path = new URL(url).pathname;
    return Promise.resolve(
      path === "/play/offline" ? ok(OFFLINE_HTML) : ok(path),
    );
  }

  it("caches the offline page, the icons, the manifest and the page's assets on install", async () => {
    const { stores, dispatch } = loadWorker(network);

    await dispatch("install");

    expect([...stores.keys()]).toEqual([SHELL]);
    expect([...(stores.get(SHELL)?.keys() ?? [])].sort()).toEqual(
      [
        "/_next/static/chunks/offline-9z.js",
        "/_next/static/css/app-8y.css",
        "/icons/icon-192.png",
        "/icons/icon-512.png",
        "/icons/icon-maskable-512.png",
        "/manifest.webmanifest",
        "/play/offline",
      ].map((path) => `${ORIGIN}${path}`),
    );
  });

  it("fails to install when the offline page is not static", async () => {
    const { dispatch } = loadWorker((url) =>
      url.endsWith("/play/offline")
        ? Promise.resolve(ok("", { "Cache-Control": "private, no-store" }))
        : network(url),
    );

    await expect(dispatch("install")).rejects.toThrow("/play/offline");
  });

  it("deletes the older deploys' shell caches on activate, and only those", async () => {
    const { stores, dispatch } = loadWorker(network);
    stores.set(`${SHELL_CACHE_PREFIX}v1`, new Map());
    stores.set(SHELL, new Map());
    stores.set(WORDS, new Map());

    await dispatch("activate");

    expect([...stores.keys()]).toEqual([SHELL, WORDS]);
  });

  it("serves a shell file from the cache once it has fetched it", async () => {
    const { fetch, dispatch } = loadWorker(network);
    const request = new Request(`${ORIGIN}/_next/static/chunks/a.js`);

    const first = await dispatch("fetch", request);
    const second = await dispatch("fetch", request);

    expect(await first?.text()).toBe("/_next/static/chunks/a.js");
    expect(await second?.text()).toBe("/_next/static/chunks/a.js");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("shows the offline page for a page under /play without a network", async () => {
    let online = true;
    const { dispatch } = loadWorker((url) =>
      online ? network(url) : Promise.reject(new TypeError("Failed to fetch")),
    );
    await dispatch("install");
    online = false;

    // A Request cannot be built with mode "navigate" outside a browser.
    const navigation = get("/play/kotor", "navigate") as unknown as Request;
    const response = await dispatch("fetch", navigation);

    expect(await response?.text()).toBe(OFFLINE_HTML);
  });

  it("loads a page from the network while online, and caches none", async () => {
    const { stores, dispatch } = loadWorker(network);

    const navigation = get("/play/kotor", "navigate") as unknown as Request;
    const response = await dispatch("fetch", navigation);

    expect(await response?.text()).toBe("/play/kotor");
    expect(stores.get(SHELL)?.has(`${ORIGIN}/play/kotor`) ?? false).toBe(false);
  });

  it("leaves an API request to the browser", async () => {
    const { fetch, dispatch } = loadWorker(network);

    const response = await dispatch(
      "fetch",
      new Request(`${ORIGIN}/api/v1/progress`),
    );

    expect(response).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps a word image in its own cache, and serves it from there offline", async () => {
    let online = true;
    const { stores, fetch, dispatch } = loadWorker((url) =>
      online ? network(url) : Promise.reject(new TypeError("Failed to fetch")),
    );
    const image = `${ORIGIN}/media/words/0011.webp?v=1a2b3c4d`;

    await dispatch("fetch", new Request(image));
    online = false;
    const response = await dispatch("fetch", new Request(image));

    expect(await response?.text()).toBe("/media/words/0011.webp");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect([...(stores.get(WORDS)?.keys() ?? [])]).toEqual([image]);
    expect(stores.get(SHELL)).toBeUndefined();
  });

  it("fails a word image it never cached without a network, so its placeholder shows", async () => {
    const { dispatch } = loadWorker(() =>
      Promise.reject(new TypeError("Failed to fetch")),
    );

    const image = new Request(`${ORIGIN}/media/words/0011-512.webp?v=5e6f7a8b`);

    // As without the worker: the <img> errors, and WordImage draws PlaceholderArt.
    await expect(dispatch("fetch", image)).rejects.toThrow("Failed to fetch");
  });
});
