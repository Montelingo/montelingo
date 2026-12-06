"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { FOCUS_RING } from "@/components/ui/kid-styles";
import { cn } from "@/lib/cn";
import { type Locale, LOCALES, languageTag, localeOfTag } from "@/lib/locale";
import { writeLocaleCookie } from "@/lib/locale-cookie";
import { useNavigate } from "@/lib/use-navigate";

import { updateAccountLocale } from "../api/auth-api";

/** Each language by its own name, so a grown-up finds theirs in either. */
const LANGUAGE_NAMES = {
  me: "Crnogorski",
  en: "English",
} as const satisfies Record<Locale, string>;

type LanguageSwitchProps = {
  /**
   * Signed in: the choice is saved on the account first, and a failed save
   * keeps the old language. Before an account exists, only the cookie.
   */
  saveToAccount?: boolean;
  className?: string;
};

// The interface language switch (#323, ADR 0011): "Crnogorski" and "English",
// each marked in its own language, the current one pressed. Choosing one
// keeps it in the NEXT_LOCALE cookie and re-renders the page in it, which
// keeps client state. It is for grown-ups only: the welcome, sign-in and
// sign-up pages, and the grown-ups area behind the gate.
export function LanguageSwitch({
  saveToAccount = false,
  className,
}: LanguageSwitchProps) {
  const t = useTranslations("auth.language");
  const current = localeOfTag(useLocale());
  const navigate = useNavigate();
  // The language asked for, until the page arrives in it.
  const [requested, setRequested] = useState<Locale | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const isPending = requested !== null && requested !== current;
  const shown = isPending ? requested : current;

  async function choose(locale: Locale) {
    if (locale === shown || isPending) {
      return;
    }
    setHasFailed(false);
    setRequested(locale);
    if (saveToAccount) {
      try {
        await updateAccountLocale(locale);
      } catch {
        setRequested(null);
        setHasFailed(true);
        return;
      }
    }
    writeLocaleCookie(locale);
    navigate.refresh();
  }

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <div
        role="group"
        aria-label={t("label")}
        aria-busy={isPending || undefined}
        className="inline-flex gap-1 self-start rounded-full border-2 border-kid-line bg-white p-1"
      >
        {LOCALES.map((locale) => (
          <button
            key={locale}
            type="button"
            lang={languageTag(locale)}
            aria-pressed={locale === shown}
            aria-disabled={isPending || undefined}
            onClick={() => void choose(locale)}
            className={cn(
              "min-h-touch rounded-full px-4 text-base font-semibold",
              locale === shown
                ? "bg-kid-ink text-white"
                : "text-kid-ink hover:bg-kid-fog",
              isPending ? "cursor-wait" : undefined,
              FOCUS_RING,
            )}
          >
            {LANGUAGE_NAMES[locale]}
          </button>
        ))}
      </div>
      {hasFailed ? (
        <p role="alert" className="text-base font-medium text-kid-red">
          {t("failed")}
        </p>
      ) : null}
    </div>
  );
}
