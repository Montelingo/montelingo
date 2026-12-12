import { describe, expect, it } from "vitest";

import nextConfig from "./next.config";

/** The headers of the rule for `source` that has no condition. */
async function headersFor(source: string) {
  const rules = (await nextConfig.headers?.()) ?? [];
  return (
    rules.find((rule) => rule.source === source && rule.has === undefined)
      ?.headers ?? []
  );
}

// Mirrors `next dev`'s check (next/dist/server/dev/log-requests.js), which
// tests the pattern against the request URL, query included.
function isLogged(url: string): boolean {
  if (nextConfig.logging === false) {
    return false;
  }
  const incomingRequests = nextConfig.logging?.incomingRequests;
  if (typeof incomingRequests === "boolean") {
    return incomingRequests;
  }
  return !(incomingRequests?.ignore ?? []).some((pattern) => pattern.test(url));
}

describe("next.config", () => {
  describe("security headers", () => {
    it("sends them on every path, so nothing can frame the app", async () => {
      expect(await headersFor("/:path*")).toEqual([
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=()",
        },
      ]);
    });

    it("sets no Referrer-Policy, so /reset-password's no-referrer is the only one", async () => {
      const rules = (await nextConfig.headers?.()) ?? [];
      const policies = rules.flatMap((rule) =>
        rule.headers.filter(({ key }) => key === "Referrer-Policy"),
      );
      expect(policies).toEqual([
        { key: "Referrer-Policy", value: "no-referrer" },
      ]);
    });
  });

  describe("/reset-password headers", () => {
    it("keeps the token out of Referer headers and search indexes", async () => {
      expect(await headersFor("/reset-password")).toEqual([
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ]);
    });

    it("leaves the other auth pages alone", async () => {
      expect(await headersFor("/forgot-password")).toEqual([]);
      expect(await headersFor("/sign-in")).toEqual([]);
    });
  });

  describe("/sw.js headers", () => {
    it("never serves the service worker from the HTTP cache", async () => {
      expect(await headersFor("/sw.js")).toEqual([
        { key: "Cache-Control", value: "no-cache" },
      ]);
    });
  });

  describe("/media/words headers", () => {
    it("caches word images for a year, since their URL carries the file's hash", async () => {
      expect(await headersFor("/media/words/:path*")).toEqual([
        { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
      ]);
    });

    it("leaves the pages alone, which must not be cached", async () => {
      expect(await headersFor("/")).toEqual([]);
      const pageHeaders = await headersFor("/:path*");
      expect(pageHeaders.map(({ key }) => key)).not.toContain("Cache-Control");
    });
  });

  it("keeps a shown page in the router's cache, so going back to it shows no skeleton", () => {
    expect(nextConfig.experimental?.staleTimes).toEqual({ dynamic: 300 });
  });

  describe("icon and map art headers", () => {
    it.each(["/learner/:path*", "/maps/:path*"])(
      "lets a reload draw %s from the cache, checking for a new one behind it",
      async (source) => {
        expect(await headersFor(source)).toEqual([
          {
            key: "Cache-Control",
            value: "public, max-age=3600, stale-while-revalidate=86400",
          },
        ]);
      },
    );
  });

  describe("versioned map art headers", () => {
    it("caches a map file for a year when its URL carries the file's hash", async () => {
      const rules = (await nextConfig.headers?.()) ?? [];
      const versioned = rules.findIndex(
        (rule) =>
          rule.source === "/maps/:path*" &&
          rule.has?.some(({ type, key }) => type === "query" && key === "v"),
      );
      expect(rules[versioned]?.headers).toEqual([
        { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
      ]);
      // After the hour's rule, so its Cache-Control wins for a versioned URL.
      const hourly = rules.findIndex(
        (rule) => rule.source === "/maps/:path*" && rule.has === undefined,
      );
      expect(versioned).toBeGreaterThan(hourly);
    });
  });

  describe("dev request logging", () => {
    it.each([
      "/reset-password",
      "/reset-password?token=secret",
      "/reset-password/?token=secret",
      "/reset-password?_rsc=1a2b3&token=secret",
    ])("never logs %s, whose query can hold the token", (url) => {
      expect(isLogged(url)).toBe(false);
    });

    it.each([
      "/",
      "/forgot-password",
      "/sign-in?notice=password-updated",
      "/reset-password-help",
      "/lessons/reset-password",
    ])("still logs %s", (url) => {
      expect(isLogged(url)).toBe(true);
    });
  });
});
