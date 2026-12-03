import type { Locale } from "@/lib/locale";

import en from "../../messages/en.json";
import me from "../../messages/me.json";

/** The shape of a catalog: Montenegrin's, which every other must match. */
export type Messages = typeof me;

/**
 * Both catalogs (ADR 0011). Typed as Montenegrin's shape, so a message missing
 * from `en.json` fails the type-check; `catalogs.test.ts` catches one only in
 * `en.json` and any message that does not parse.
 */
export const MESSAGES: Record<Locale, Messages> = { me, en };
