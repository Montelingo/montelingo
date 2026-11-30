import { afterEach, describe, expect, it, vi } from "vitest";

import {
  clearAccountCaches,
  SHELL_CACHE_PREFIX,
  syncServiceWorker,
} from "./service-worker";

function fakeContainer(
  registrations: { unregister: () => Promise<boolean> }[],
) {
  return {
    register: vi.fn(() => Promise.resolve({})),
    getRegistrations: vi.fn(() => Promise.resolve(registrations)),
  } as unknown as ServiceWorkerContainer & {
    register: ReturnType<typeof vi.fn>;
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("syncServiceWorker", () => {
  it("registers /sw.js with the deploy's version in a production build", async () => {
    const container = fakeContainer([]);

    await syncServiceWorker({ isProduction: true, version: "abc", container });

    expect(container.register).toHaveBeenCalledWith("/sw.js?v=abc", {
      scope: "/",
      updateViaCache: "none",
    });
  });

  it("registers nothing under next dev, and removes a worker left behind", async () => {
    const unregister = vi.fn(() => Promise.resolve(true));
    const container = fakeContainer([{ unregister }]);

    await syncServiceWorker({ isProduction: false, version: "x", container });

    expect(container.register).not.toHaveBeenCalled();
    expect(unregister).toHaveBeenCalledTimes(1);
  });

  it("does nothing without service workers (outside a secure context)", async () => {
    await expect(
      syncServiceWorker({
        isProduction: true,
        version: "x",
        container: undefined,
      }),
    ).resolves.toBeUndefined();
  });

  it("swallows a failed registration", async () => {
    const container = fakeContainer([]);
    container.register.mockRejectedValue(new Error("SecurityError"));

    await expect(
      syncServiceWorker({ isProduction: true, version: "x", container }),
    ).resolves.toBeUndefined();
  });
});

describe("clearAccountCaches", () => {
  it("deletes every cache but the shell's", async () => {
    const names = [`${SHELL_CACHE_PREFIX}abc`, "montelingo-words", "other"];
    const remove = vi.fn(() => Promise.resolve(true));
    vi.stubGlobal("caches", {
      keys: () => Promise.resolve(names),
      delete: remove,
    });

    await clearAccountCaches();

    expect(remove.mock.calls).toEqual([["montelingo-words"], ["other"]]);
  });

  it("does nothing without Cache Storage", async () => {
    vi.stubGlobal("caches", undefined);

    await expect(clearAccountCaches()).resolves.toBeUndefined();
  });

  it("never throws when the browser refuses the storage", async () => {
    vi.stubGlobal("caches", {
      keys: () => Promise.reject(new DOMException("denied", "SecurityError")),
    });

    await expect(clearAccountCaches()).resolves.toBeUndefined();
  });
});
