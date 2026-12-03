import type { LanguageTag } from "@/lib/locale";

import type { Messages } from "./messages";

// Typed keys: `t("home.signedOut.title")` is checked against me.json, so a
// missing or misspelt key fails the type-check.
declare module "next-intl" {
  interface AppConfig {
    Locale: LanguageTag;
    Messages: Messages;
  }
}
