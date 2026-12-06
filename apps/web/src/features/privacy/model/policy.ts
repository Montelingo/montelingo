/** The privacy policy page, readable without signing in (#255). */
export const PRIVACY_PATH = "/privatnost";

/**
 * The version of the policy text this app ships, the day it takes effect
 * (ADR 0008). It must equal the API's `PRIVACY_POLICY_VERSION` (#250): the
 * texts are `content/<version>.mdx` and its English, `content/<version>.en.mdx`
 * (#325), and a new version is new files.
 *
 * The texts are Markdown with JSX (the data table), with headings from level
 * 2 (the page's title is level 1). 2026-12-01 is Product's approved text; its
 * English is a translation awaiting review, and says so.
 */
export const PRIVACY_POLICY_VERSION = "2026-12-01";
