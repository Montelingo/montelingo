import { safeRedirectPath } from "./redirect";
import { PLACEHOLDER_ORIGIN } from "./url-path";

export const HOME_PATH = "/";
export const ACCOUNT_PATH = "/account";
// The learner area: the map, and the regions and places under it.
export const PLAY_PATH = "/play";
// What the service worker shows under /play without a network: static, with
// nothing of any account, so it needs no session (#215).
export const PLAY_OFFLINE_PATH = "/play/offline";
export const SIGN_IN_PATH = "/sign-in";
export const SIGN_UP_PATH = "/sign-up";
export const FORGOT_PASSWORD_PATH = "/forgot-password";
export const RESET_PASSWORD_PATH = "/reset-password";
// The account's data as a JSON download, through the same-origin proxy (#258).
export const ACCOUNT_EXPORT_PATH = "/api/v1/account/export";

// Where a learner lands after signing in when nothing else was asked for.
const DEFAULT_REDIRECT_PATH = PLAY_PATH;

// The auth pages, compared lowercased: never a destination after signing in.
const AUTH_PAGE_PATHS: ReadonlySet<string> = new Set(
  [SIGN_IN_PATH, SIGN_UP_PATH, FORGOT_PASSWORD_PATH, RESET_PASSWORD_PATH].map(
    (path) => path.toLowerCase(),
  ),
);

/**
 * Where to send the user once they are signed in: `next` when
 * `safeRedirectPath()` accepts it and it is not an auth page, otherwise the
 * map (`/play`). An auth page would only redirect a signed-in user again,
 * dropping the rest of the `next` chain.
 */
export function postAuthRedirectPath(next: unknown): string {
  const path = safeRedirectPath(next, DEFAULT_REDIRECT_PATH);
  return isAuthPagePath(path) ? DEFAULT_REDIRECT_PATH : path;
}

// Messages the sign-in page shows from its `?notice=`, as keys of the
// catalogs' `auth.notices`. Only these are accepted, so a link can never put
// its own text on the page.
export const SIGN_IN_NOTICES = {
  "password-updated": "passwordUpdated",
} as const;

export type SignInNotice = keyof typeof SIGN_IN_NOTICES;

/** Reads the sign-in page's `?notice=`: a known notice, or `null`. */
export function parseSignInNotice(value: unknown): SignInNotice | null {
  if (typeof value !== "string" || !Object.hasOwn(SIGN_IN_NOTICES, value)) {
    return null;
  }
  return value as SignInNotice;
}

/** Links to the sign-in page showing `notice` above the form. */
export function signInNoticeHref(notice: SignInNotice): string {
  return `${SIGN_IN_PATH}?${new URLSearchParams({ notice }).toString()}`;
}

// Messages the welcome screen shows a visitor from its `?notice=`, as the
// sign-in page's: only these keys, never text from the link.
export const HOME_NOTICES = {
  "account-deleted": "accountDeleted",
} as const;

export type HomeNotice = keyof typeof HOME_NOTICES;

/** A message of the catalogs' `auth.notices`. */
export type AuthNoticeKey =
  | (typeof SIGN_IN_NOTICES)[SignInNotice]
  | (typeof HOME_NOTICES)[HomeNotice];

/** Reads the welcome screen's `?notice=` as its message's key, or `null`. */
export function homeNoticeKey(value: unknown): AuthNoticeKey | null {
  if (typeof value !== "string" || !Object.hasOwn(HOME_NOTICES, value)) {
    return null;
  }
  return HOME_NOTICES[value as HomeNotice];
}

/** Links to the welcome screen showing `notice`. */
export function homeNoticeHref(notice: HomeNotice): string {
  return `${HOME_PATH}?${new URLSearchParams({ notice }).toString()}`;
}

/**
 * Links to an auth page, carrying where to go after signing in as `?next=`.
 * `next` is checked with `postAuthRedirectPath()` first, and the parameter is
 * left out when it is missing, unsafe, an auth page, or the default.
 */
export function authPageHref(page: string, next: unknown): string {
  const redirectTo = postAuthRedirectPath(next);
  if (redirectTo === DEFAULT_REDIRECT_PATH) {
    return page;
  }
  return `${page}?${new URLSearchParams({ next: redirectTo }).toString()}`;
}

/**
 * The sign-in page, returning to `next` afterwards. Protected pages and the
 * proxy use it to send a signed-out visitor to sign in.
 */
export function signInHref(next: unknown): string {
  return authPageHref(SIGN_IN_PATH, next);
}

// Matches the way a request could still reach an auth page: percent-encoded
// (`/%73ign-in`, decoded by the router), with trailing slashes (redirected
// to the bare path), or in another case (treated the same, to be safe).
function isAuthPagePath(path: string): boolean {
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(path, PLACEHOLDER_ORIGIN).pathname);
  } catch {
    return true;
  }
  const trimmed = pathname.replace(/\/+$/, "") || "/";
  return AUTH_PAGE_PATHS.has(trimmed.toLowerCase());
}
