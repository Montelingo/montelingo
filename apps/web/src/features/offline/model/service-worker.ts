// The service worker is public/sw.js (#215, ADR 0010). Its shell caches are
// named after this prefix and the deploy, and hold nothing of any account.
// Every other cache this origin keeps (word images, from #216) does.
export const SHELL_CACHE_PREFIX = "montelingo-shell-";

/**
 * Where the page registers the worker: `/sw.js` with the deploy's version,
 * so every deploy is a new worker that the browser installs.
 */
export function serviceWorkerUrl(version: string): string {
  return `/sw.js?${new URLSearchParams({ v: version }).toString()}`;
}

type SyncOptions = {
  /** A production build. `next dev` rebuilds on every change, so no worker. */
  isProduction: boolean;
  /** The deploy's version, stamped at build time (next.config.ts). */
  version: string;
  /** `navigator.serviceWorker`, which is missing outside a secure context. */
  container: ServiceWorkerContainer | undefined;
};

/**
 * Registers the worker in a production build. Elsewhere it removes any worker
 * a production build left on this origin (such as `next start` on the same
 * port), which would otherwise serve `next dev` its old shell.
 */
export async function syncServiceWorker({
  isProduction,
  version,
  container,
}: SyncOptions): Promise<void> {
  if (container === undefined) {
    return;
  }
  try {
    if (isProduction) {
      await container.register(serviceWorkerUrl(version), {
        scope: "/",
        updateViaCache: "none",
      });
      return;
    }
    const registrations = await container.getRegistrations();
    await Promise.all(registrations.map((r) => r.unregister()));
  } catch {
    // No worker: the app works as before, online only.
  }
}

/**
 * Deletes every cache that may hold something of the signed-in account,
 * before sign-out or after the account is deleted (ADR 0010). The shell
 * caches stay: they hold the same files for everyone, and the offline page.
 * Never throws: storage the browser refuses has nothing to clear.
 */
export async function clearAccountCaches(): Promise<void> {
  if (typeof caches === "undefined") {
    return;
  }
  try {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) => !name.startsWith(SHELL_CACHE_PREFIX))
        .map((name) => caches.delete(name)),
    );
  } catch {
    // Cache Storage is unavailable (a private window, blocked site data).
  }
}
