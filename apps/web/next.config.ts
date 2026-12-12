import createMDX from "@next/mdx";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Its URL carries a password-reset token (`?token=`).
const RESET_PASSWORD_PATH = "/reset-password";

// Word images (public/media/words). The API versions each URL with the file's
// hash (`?v=<hash>`, #205), so a redrawn image gets a new URL and the browser
// may keep a file for a year without asking again.
const WORD_IMAGES_PATH = "/media/words/:path*";

// The learner's icons (public/learner) and the map's art (public/maps). An
// icon's URL carries no hash, so it is not cached for long, but long enough
// that a reload draws it from the cache at once instead of blanking it while
// the browser asks the server whether it changed. After an hour, the browser
// still draws the cached file and checks for a new one behind it.
const ART_CACHE_CONTROL = "public, max-age=3600, stale-while-revalidate=86400";
const ART_PATHS = ["/learner/:path*", "/maps/:path*"];
// The map's art as the app asks for it: its URL carries the file's hash
// (`?v=<hash>`, mapArtUrl), so a redrawn file gets a new URL and the browser
// may keep each one for a year, like a word image. This rule comes after
// ART_PATHS', so its Cache-Control wins for a versioned URL.
const MAP_ART_PATH = "/maps/:path*";
const VERSIONED = [{ type: "query" as const, key: "v" }];
// A file whose URL carries its hash never changes under it.
const IMMUTABLE = "public, max-age=31536000, immutable";

// The service worker (public/sw.js). The browser checks it for an update on
// every navigation, so it is never served from the HTTP cache.
const SERVICE_WORKER_PATH = "/sw.js";

// Security headers for every response, pages and the /api/* proxy alike.
// Nothing may frame the app, so no other site can lay it under a click trap
// (frame-ancestors for current browsers, X-Frame-Options for old ones).
// Responses are read only as the type they declare. The app uses no camera,
// microphone or location, so no page, or anything it loads, can ask for them.
// No site-wide Referrer-Policy: the browsers' default is already
// strict-origin-when-cross-origin, and /reset-password sets its own.
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

// Different on every build, so every deploy registers a new service worker
// (/sw.js?v=<version>) with its own shell cache (ADR 0010, #215).
const DEPLOY_VERSION =
  process.env.NEXT_PUBLIC_DEPLOY_VERSION ?? Date.now().toString(36);

const nextConfig: NextConfig = {
  output: "standalone",
  // @app/api-client ships TypeScript source, so Next.js must compile it.
  transpilePackages: ["@app/api-client"],
  env: { NEXT_PUBLIC_DEPLOY_VERSION: DEPLOY_VERSION },
  experimental: {
    // The router keeps a page it has shown for 5 minutes (Next's default for
    // a dynamic page is 0), so going back to a screen, by a tab, a link or
    // Back, shows it at once instead of its skeleton, and refreshes nothing.
    // It is never stale where it matters: saving a result (useSaveResult) and
    // adding a player refresh the router, which drops its cache, and switching
    // players and signing out load a new document.
    staleTimes: { dynamic: 300 },
  },
  // Headers apply before any of the page is parsed. Next.js renders the page's
  // own <meta name="referrer"> after the stylesheet and scripts in <head>,
  // which the browser may already be requesting with the full URL as Referer.
  headers() {
    return Promise.resolve([
      { source: "/:path*", headers: SECURITY_HEADERS },
      {
        source: RESET_PASSWORD_PATH,
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          // No Cache-Control: Next.js already sends no-store for this dynamic
          // page (every site page is, since the site header in
          // (site)/layout.tsx reads cookies).
        ],
      },
      {
        source: SERVICE_WORKER_PATH,
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
      ...ART_PATHS.map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: ART_CACHE_CONTROL }],
      })),
      {
        source: MAP_ART_PATH,
        has: VERSIONED,
        headers: [{ key: "Cache-Control", value: IMMUTABLE }],
      },
      {
        source: WORD_IMAGES_PATH,
        headers: [{ key: "Cache-Control", value: IMMUTABLE }],
      },
    ]);
  },
  logging: {
    // `next dev` logs each request's URL with its query, which would print the token.
    incomingRequests: { ignore: [/^\/reset-password(?:[/?]|$)/] },
  },
};

// Compiles imported .mdx files at build time (the privacy policy, #255), so
// their text is part of the bundle and needs no file read in the standalone
// server.
const withMDX = createMDX();
// The interface language, from the NEXT_LOCALE cookie (ADR 0011).
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(withMDX(nextConfig));
